import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test, type TestContext } from 'node:test'
import { applyTestMigrations, createTestDatabase, migrationFiles } from '../../../scripts/test-database.ts'
import { projects } from '../../database/schema/index.ts'
import { findBuilderBySlug, getBuilderById } from '../../services/builders.ts'
import { findProjectByUrl, getProjectById } from '../../services/projects.ts'

const globals = globalThis as unknown as Record<string, unknown>
globals.defineEventHandler = (handler: unknown) => handler
globals.getRouterParam = (event: { slug: string }) => event.slug
globals.getQuery = (event: { query?: object }) => event.query ?? {}
globals.setResponseStatus = (event: { status: number }, status: number) => { event.status = status }
globals.setResponseHeader = (event: { cache: string }, key: string, value: string) => {
  if (key === 'cache-control') event.cache = value
}
const list = (await import('./index.get.ts')).default
const detail = (await import('./[slug].get.ts')).default
const project = (await import('../projects/[slug].get.ts')).default
const catalog = (await import('../projects/index.get.ts')).default
const legacy = (await import('../directory/products.get.ts')).default

// Only mock the external Clerk SDK, preserving the session and D1 role checks.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@clerk/nuxt/server') {
      return { url: 'data:text/javascript,export function clerkClient(){throw new Error("External call")}', shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const { createBuilder, updateBuilder, setBuilderPublished, verifyProjectBuilder, unlinkProjectBuilder } = await import('../../services/builder-admin.ts')
hooks.deregister()

function request(binding: unknown, slug = '', userId?: string) {
  return {
    context: { cloudflare: { env: { DB: binding } }, auth: () => ({ isAuthenticated: !!userId, userId }) },
    slug, status: 200, cache: '',
  }
}

async function readDirectory(binding: unknown, query: Record<string, string> = {}) {
  const event = { ...request(binding), query: { view: 'directory', ...query } }
  const result = await list(event as never)
  assert.equal(event.cache, 'no-store')
  assert.ok(result.success && 'page' in result.data)
  return result.data
}

function setup(t: TestContext) {
  const db = createTestDatabase()
  t.after(db.close)
  db.sqlite.exec(`INSERT INTO users(id,clerk_user_id,primary_email,role,created_at,updated_at,last_seen_at)
    VALUES ('a','admin','private@example.org','admin',1,1,1), ('u','viewer',null,'user',1,1,1)`)
  const admin = request(db.binding, '', 'admin') as never
  const read = (slug = '') => request(db.binding, slug) as never
  return { ...db, admin, read }
}
const now = new Date('2025-01-01T00:00:00Z')
function fixture(slug: string, publishedAt: Date | null = now) {
  const websiteUrl = `https://${slug}.example/`
  return {
    slug, id: slug, name: slug, websiteUrl, normalizedUrl: websiteUrl, stage: 'Building' as const,
    category: 'Design' as const, createdAt: now, updatedAt: now, publishedAt,
  }
}
const profile = { slug: 'studio', name: 'Studio', type: 'Team' as const }

test('directory pages verified portfolios in three reads, sorts and searches across the full result', async (t) => {
  const db = setup(t)
  assert.deepEqual(await readDirectory(db.binding), { total: 0, projectCount: 0, builders: [], page: 1 })
  const addBuilder = db.sqlite.prepare(`INSERT INTO builders(id,slug,name,type,headline,published_at,created_at)
    VALUES(?,?,?,?,?,?,1)`)
  const addCredit = db.sqlite.prepare('INSERT INTO project_builders(project_id,builder_id,verified_at) VALUES(?,?,1)')
  const sizes = [7, 5, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]
  for (const [i, size] of sizes.entries()) {
    const id = 'studio-' + i
    addBuilder.run(id, id, i === 1 ? 'atlas' : 'Group ' + i, i === 0 ? 'Company' : 'Team', i === 2 ? '100%_Local' : null, i + 1)
    for (let j = 0; j < size; j++) {
      const slug = `tool-${i}-${j}`
      await db.database.insert(projects).values(fixture(slug, new Date(now.getTime() + j * 1000)))
      addCredit.run(slug, id)
    }
  }
  const reads = t.mock.method(db.binding, 'prepare')
  const first = await readDirectory(db.binding)
  assert.equal(reads.mock.callCount(), 3)
  assert.equal(first.total, 13)
  assert.equal(first.projectCount, 25)
  assert.equal(first.builders.length, 12)
  assert.equal(first.builders[0]?.slug, 'studio-12')
  const last = await readDirectory(db.binding, { page: '2' })
  assert.deepEqual(last.builders.map(b => b.slug), ['studio-0'])
  assert.deepEqual(await readDirectory(db.binding, { page: '999' }), last)
  assert.equal((await readDirectory(db.binding, { sort: 'name-asc' })).builders[0]?.name, 'atlas')
  assert.equal((await readDirectory(db.binding, { sort: 'name-desc' })).builders[0]?.name, 'Group 9')
  const most = await readDirectory(db.binding, { sort: 'projects' })
  assert.deepEqual(most.builders.slice(0, 4).map(b => b.projectCount), [7, 5, 3, 1])
  assert.deepEqual(most.builders[0]?.projects.map(p => p.id), Array.from({ length: 7 }, (_, j) => 'tool-0-' + (6 - j)))
  assert.deepEqual(most.builders[0]?.projects[0], { id: 'tool-0-6', slug: 'tool-0-6', name: 'tool-0-6', logoUrl: null })
  assert.equal((await readDirectory(db.binding, { type: 'Team', q: ' GROup ' })).total, 11)
  assert.equal((await readDirectory(db.binding, { q: 'company' })).total, 1)
  assert.equal((await readDirectory(db.binding, { q: 'studio-0' })).total, 1)
  assert.equal((await readDirectory(db.binding, { q: '%_' })).total, 1)
  assert.equal((await readDirectory(db.binding, { q: 'tool' })).total, 0)
  const original = await list(request(db.binding) as never)
  assert.equal(original.data?.builders.length, 13)
  assert.ok(!Object.hasOwn(original.data?.builders[0] ?? {}, 'projects'))
  for (const query of [{ page: '0' }, { sort: 'popular' }, { type: 'People' }, { q: ['a', 'b'] }]) {
    const event = { ...request(db.binding), query: { view: 'directory', ...query } }
    assert.deepEqual(await list(event as never), { success: false, code: 'INVALID_QUERY', data: null })
    assert.equal(event.status, 400)
  }
})

test('directory withholds unverified, withdrawn and future credits and profiles without consent', async (t) => {
  const db = setup(t)
  await db.database.insert(projects).values([fixture('visible'), fixture('private'), fixture('hidden'), fixture('future')])
  db.sqlite.exec(`INSERT INTO builders(id,slug,name,type,published_at,created_at)
    VALUES('b','team','Team','Team',1,1),('p','person','Person','Person',1,1);
    INSERT INTO project_builders(project_id,builder_id,verified_at)
    VALUES('visible','b',1),('private','p',1),('hidden','b',null),('future','b',unixepoch()+600)`)
  const page = await readDirectory(db.binding)
  assert.equal(page.total, 1)
  assert.equal(page.projectCount, 1)
  assert.deepEqual(page.builders[0]?.projects.map(p => p.slug), ['visible'])
  assert.doesNotMatch(JSON.stringify(page), /private|hidden|future|person/)
  db.sqlite.exec("UPDATE project_builders SET verified_at=null WHERE project_id='visible'")
  assert.equal((await readDirectory(db.binding)).total, 0)
})

test('0005 preserves multiple historical links and keeps them private until separately reviewed', async (t) => {
  const db = createTestDatabase(migrationFiles.slice(0, 5))
  t.after(db.close)
  // The 0004 database predates the first-publication column in the current ORM.
  db.sqlite.exec(`insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values('old','old','Old','https://old.example','https://old.example/','Design','Building',1,1,1)`)
  db.sqlite.exec(`INSERT INTO builders(id,slug,name,created_at) VALUES ('b','one','One',1), ('c','two','Two',2);
    INSERT INTO project_builders(project_id,builder_id) VALUES ('old','b'),('old','c');`)
  applyTestMigrations(db.sqlite, migrationFiles.slice(5))
  assert.deepEqual(db.sqlite.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM project_builders WHERE verified_at IS NULL').get()?.n, 2)
  assert.equal((await getBuilderById(db.database, 'b'))?.slug, 'one')
  db.sqlite.exec('UPDATE builders SET published_at=10')
  assert.deepEqual((await project(request(db.binding, 'old') as never)).data?.builders, [])
  assert.equal((await list(request(db.binding) as never)).data?.total, 0)
  db.sqlite.exec("INSERT INTO users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) VALUES('a','admin','admin',1,1,1)")
  const admin = request(db.binding, '', 'admin') as never
  await verifyProjectBuilder(admin, 'old', 'b')
  await assert.rejects(verifyProjectBuilder(admin, 'old', 'c'), { code: 'BUILDER_CONFLICT' })
  assert.throws(() => db.sqlite.exec("UPDATE project_builders SET verified_at=12 WHERE builder_id='c'"), /UNIQUE/)
  assert.deepEqual((await project(request(db.binding, 'old') as never)).data?.builders, [])
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM project_builders').get()?.n, 2)
})

test('standalone project reads and normalized lookup never create identities', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await db.database.insert(projects).values(fixture('alone'))
  const result = await project(request(db.binding, 'alone') as never)
  assert.deepEqual(result.data?.builders, [])
  assert.equal(result.data?.claimStatus, 'unclaimed')
  assert.equal((await findProjectByUrl(db.database, 'https://ALONE.example/?utm_source=test#about'))?.id, 'alone')
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM users').get()?.n, 0)
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM builders').get()?.n, 0)
})

test('admin approval, verified credits, duplicate checks and withdrawal stay independent of claims', async (t) => {
  const db = setup(t)
  await db.database.insert(projects).values([fixture('first'), fixture('second'), fixture('hidden', null), fixture('future', new Date('2100-01-01'))])
  db.sqlite.exec(`INSERT INTO submissions(id,url,normalized_url,status,submitted_at,review_note)
    VALUES('inbox','https://inbox.example','https://inbox.example/','pending',1,'Secret review')`)
  const builder = await createBuilder(db.admin, profile)
  assert.equal((await findBuilderBySlug(db.database, 'studio'))?.id, builder.id)
  await assert.rejects(createBuilder(db.admin, profile), { code: 'SLUG_TAKEN' })
  await assert.rejects(updateBuilder(db.admin, builder.id, { websiteUrl: 'javascript:alert(1)' }), { code: 'INVALID_BODY' })
  await updateBuilder(db.admin, builder.id, { headline: 'Team site', websiteUrl: 'https://studio.example/' })
  await verifyProjectBuilder(db.admin, 'hidden', builder.id)
  await assert.rejects(setBuilderPublished(db.admin, builder.id, true), { code: 'NO_PUBLIC_PROJECT' })
  for (const id of ['first', 'first', 'second', 'future']) await verifyProjectBuilder(db.admin, id, builder.id)
  assert.deepEqual((await project(db.read('first'))).data?.builders, [])
  assert.equal((await list(db.read())).data?.total, 0)
  await setBuilderPublished(db.admin, builder.id, true)
  const result = await detail(db.read('studio'))
  assert.equal(result.data?.claimStatus, 'unclaimed')
  assert.equal(result.data?.headline, 'Team site')
  assert.equal(result.data?.projectCount, 2)
  assert.deepEqual(result.data?.projects.map(item => item.slug), ['first', 'second'])
  const directory = await catalog(db.read())
  assert.equal(directory.data?.total, 2)
  assert.equal(directory.data?.catalog.builders, 1)
  assert.equal(directory.data?.projects[0]?.claimStatus, 'unclaimed')
  assert.equal(directory.data?.projects[0]?.builders[0]?.id, builder.id)
  const visible = await list(db.read())
  assert.equal(visible.data?.total, 1)
  assert.equal(visible.data?.projectCount, 2)
  assert.deepEqual((await readDirectory(db.binding)).builders[0]?.projects.map(p => p.slug), ['first', 'second'])
  assert.ok(result.data?.updatedAt && Number.isFinite(Date.parse(result.data.updatedAt)))
  assert.equal(visible.data?.builders[0]?.updatedAt, result.data?.updatedAt)
  assert.doesNotMatch(JSON.stringify([result, visible, directory]), /private@example|Secret review|reviewNote|normalizedUrl|verifiedAt|createdAt|claimId|userId|owner|clerk|inbox|hidden|future/)
  const old = await legacy(db.read())
  assert.ok('products' in old)
  assert.deepEqual(old.products.map(item => item.slug), ['first', 'second'])
  db.sqlite.exec("UPDATE projects SET published_at=NULL WHERE id='first'")
  assert.deepEqual((await readDirectory(db.binding)).builders[0]?.projects.map(p => p.slug), ['second'])
  assert.equal((await detail(db.read('studio'))).data?.projectCount, 1)
  assert.equal((await catalog(db.read())).data?.total, 1)
  await setBuilderPublished(db.admin, builder.id, false)
  assert.equal((await readDirectory(db.binding)).total, 0)
  assert.equal((await detail(db.read('studio'))).data, null)
  assert.deepEqual((await project(db.read('second'))).data?.builders, [])
  await setBuilderPublished(db.admin, builder.id, true)
  await unlinkProjectBuilder(db.admin, 'second', builder.id)
  assert.equal((await list(db.read())).data?.total, 0)
  assert.equal((await catalog(db.read())).data?.catalog.builders, 0)
})

test('failed changes preserve existing credits, precise repeated unlink leaves other entities intact', async (t) => {
  const db = setup(t)
  await db.database.insert(projects).values([fixture('a'), fixture('b')])
  const first = await createBuilder(db.admin, profile)
  const other = await createBuilder(db.admin, { ...profile, slug: 'different' })
  await assert.rejects(updateBuilder(db.admin, other.id, { slug: first.slug }), { code: 'SLUG_TAKEN' })
  await verifyProjectBuilder(db.admin, 'a', first.id)
  await verifyProjectBuilder(db.admin, 'b', first.id)
  await setBuilderPublished(db.admin, first.id, true)
  await assert.rejects(verifyProjectBuilder(db.admin, 'missing', first.id), { code: 'NOT_FOUND' })
  await assert.rejects(verifyProjectBuilder(db.admin, 'a', 'missing'), { code: 'NOT_FOUND' })
  await assert.rejects(verifyProjectBuilder(db.admin, 'a', other.id), { code: 'BUILDER_CONFLICT' })
  assert.equal((await project(db.read('a'))).data?.builders[0]?.id, first.id)
  await unlinkProjectBuilder(db.admin, 'a', first.id)
  await unlinkProjectBuilder(db.admin, 'a', first.id)
  assert.ok(await getProjectById(db.database, 'a'))
  assert.ok(await getBuilderById(db.database, first.id))
  assert.deepEqual((await project(db.read('a'))).data?.builders, [])
  assert.deepEqual((await detail(db.read('studio'))).data?.projects.map(row => row.id), ['b'])
  assert.deepEqual(db.sqlite.prepare('PRAGMA foreign_key_check').all(), [])
})

test('anonymous and ordinary sessions cannot create, edit, publish, credit or remove credits', async (t) => {
  const db = setup(t)
  await db.database.insert(projects).values(fixture('p'))
  const { id } = await createBuilder(db.admin, profile)
  await verifyProjectBuilder(db.admin, 'p', id)
  for (const userId of [undefined, 'viewer']) {
    const event = request(db.binding, '', userId) as never
    const code = userId ? 'FORBIDDEN' : 'UNAUTHORIZED'
    await assert.rejects(createBuilder(event, profile), { code })
    await assert.rejects(updateBuilder(event, id, { name: 'Changed' }), { code })
    await assert.rejects(setBuilderPublished(event, id, true), { code })
    await assert.rejects(verifyProjectBuilder(event, 'p', id), { code })
    await assert.rejects(unlinkProjectBuilder(event, 'p', id), { code })
  }
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM project_builders').get()?.n, 1)
  assert.equal(db.sqlite.prepare("SELECT role FROM users WHERE id='u'").get()?.role, 'user')
  for (const slug of ['studio', 'missing', '../invalid']) {
    const event = request(db.binding, slug)
    assert.deepEqual(await detail(event as never), { success: false, data: null, code: 'NOT_FOUND' })
    assert.equal(event.status, 404)
    assert.equal(event.cache, 'no-store')
  }
  const offline = request(undefined, 'studio')
  await detail(offline as never)
  assert.equal(offline.status, 503)
})
