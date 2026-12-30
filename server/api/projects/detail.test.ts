import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../../../scripts/test-database.ts'
import { builders, projectBuilders, projects } from '../../database/schema/index.ts'
import { listPublishedProjects } from '../../services/projects.ts'

interface TestEvent {
  params: { slug?: string }
  context: { cloudflare: { env: { DB?: unknown } } }
  headers: Record<string, string>
  status: number
}
const globals = globalThis as unknown as Record<string, unknown>
globals.defineEventHandler = (handler: unknown) => handler
globals.getRouterParam = (event: TestEvent) => event.params.slug
globals.setResponseStatus = (event: TestEvent, status: number) => { event.status = status }
globals.setResponseHeader = (event: TestEvent, key: string, value: string) => { event.headers[key] = value }
const handler = (await import('./[slug].get.ts')).default

function event(slug?: string, binding?: unknown): TestEvent {
  return { params: { slug }, context: { cloudflare: { env: { DB: binding } } }, headers: {}, status: 200 }
}
async function call(input: TestEvent) {
  const body = await handler(input as never)
  return { status: input.status, headers: input.headers, body }
}
const now = new Date('2026-11-08T00:00:00Z')
const project = {
  id: 'a8d14e76-0bb5-4eb4-b0b8-3144844692e3', slug: 'webify-tools', name: 'Webify & Tools',
  websiteUrl: 'https://webify.tools/', normalizedUrl: 'https://webify.tools/',
  tagline: 'A real project tagline', description: 'A real project description.',
  logoUrl: 'https://webify.tools/icon.png', previewImageUrl: 'https://webify.tools/preview.png',
  category: 'Developer Tools' as const, kind: 'Web App' as const, stage: 'Launched' as const,
  isOpenSource: true, publishedAt: now, createdAt: now, updatedAt: now,
}

test('the detail API reads the exact published slug, its public builders and the same contract as the directory', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await db.database.insert(projects).values(project)
  await db.database.insert(builders).values([
    { id: 'builder-z', slug: 'zoe', name: 'Zoe', avatarUrl: 'https://example.com/zoe.png', createdAt: now },
    { id: 'builder-a', type: 'Team', slug: 'alex', name: 'Alex', avatarUrl: null, createdAt: now, publishedAt: now },
    { id: 'unrelated', slug: 'unrelated', name: 'Unrelated', avatarUrl: null, createdAt: now },
  ])
  await db.database.insert(projectBuilders).values([
    { projectId: project.id, builderId: 'builder-z' },
    { projectId: project.id, builderId: 'builder-a', verifiedAt: now },
  ])
  const result = await call(event(project.slug, db.binding))
  assert.equal(result.status, 200)
  assert.equal(result.headers['cache-control'], 'no-store')
  assert.equal(result.body.success, true)
  if (!result.body.success) return
  const catalog = await listPublishedProjects(db.database, { page: 1, pageSize: 12, sort: 'published' })
  assert.deepEqual(result.body.data, catalog.projects[0])
  // A verified credit advances the public update timestamp independently of publication.
  const stored = await db.database.select({ updatedAt: projects.updatedAt }).from(projects).get()
  assert.deepEqual(result.body.data, {
    id: project.id, slug: project.slug, name: project.name, websiteUrl: project.websiteUrl,
    tagline: project.tagline, description: project.description, logoUrl: project.logoUrl,
    previewImageUrl: project.previewImageUrl, category: project.category, kind: project.kind,
    stage: project.stage, isOpenSource: true, publishedAt: now.toISOString(), updatedAt: stored?.updatedAt.toISOString(),
    claimStatus: 'unclaimed',
    builders: [
      { id: 'builder-a', slug: 'alex', name: 'Alex', avatarUrl: null },
    ],
  })
})

test('missing and unpublished projects produce the same 404 and optional public fields remain nullable', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await db.database.insert(projects).values({ ...project, publishedAt: null })
  const missing = await call(event('unknown-project', db.binding))
  const unpublished = await call(event(project.slug, db.binding))
  assert.equal(missing.status, 404)
  assert.deepEqual(unpublished, missing)
  assert.deepEqual(missing.body, { success: false, data: null, code: 'NOT_FOUND' })
  await db.database.insert(projects).values({
    ...project, id: 'minimal', slug: 'minimal', websiteUrl: 'https://minimal.example/', normalizedUrl: 'https://minimal.example/',
    tagline: null, description: null, logoUrl: null, previewImageUrl: null, kind: null, isOpenSource: false,
  })
  const minimal = await call(event('minimal', db.binding))
  assert.equal(minimal.status, 200)
  assert.equal(minimal.body.success, true)
  if (!minimal.body.success) return
  assert.equal(minimal.body.data.description, null)
  assert.equal(minimal.body.data.claimStatus, 'unclaimed')
  assert.deepEqual(minimal.body.data.builders, [])
  assert.equal((await call(event('webify', db.binding))).status, 404)
})

test('claim status remains unclaimed across stages, including projects with builder associations', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await db.database.insert(builders).values({ id: 'linked-only', slug: 'linked-only', name: 'Linked Builder', createdAt: now })
  for (const stage of ['Building', 'Launched', 'Experiment'] as const) {
    const slug = stage.toLowerCase()
    await db.database.insert(projects).values({
      ...project, id: slug, slug, stage, websiteUrl: `https://${slug}.example/`, normalizedUrl: `https://${slug}.example/`,
    })
    await db.database.insert(projectBuilders).values({ projectId: slug, builderId: 'linked-only' })
    const result = await call(event(slug, db.binding))
    assert.equal(result.body.success, true)
    if (!result.body.success) return
    assert.equal(result.body.data.claimStatus, 'unclaimed', stage)
    assert.deepEqual(result.body.data.builders, [])
  }
})

test('malformed slugs return 404 before accessing D1', async () => {
  let queries = 0
  const binding = { prepare: () => { queries++; throw new Error('Unexpected query') }, batch: async () => [] }
  for (const slug of [undefined, '', 'Webify', '-webify', 'webify-', 'webify--tools', '../private', "x' OR 1=1", 'a'.repeat(81)]) {
    const result = await call(event(slug, binding))
    assert.equal(result.status, 404, slug)
    assert.deepEqual(result.body, { success: false, data: null, code: 'NOT_FOUND' })
  }
  assert.equal(queries, 0)
})

test('D1 unavailability and query failures return safe errors', async () => {
  const unavailable = await call(event(project.slug))
  assert.equal(unavailable.status, 503)
  assert.deepEqual(unavailable.body, { success: false, data: null, code: 'SERVICE_UNAVAILABLE' })
  const broken = await call(event(project.slug, {
    prepare: () => { throw new Error('SQL and private data must not be exposed') }, batch: async () => [],
  }))
  assert.equal(broken.status, 500)
  assert.deepEqual(broken.body, { success: false, data: null, code: 'INTERNAL_ERROR' })
})
