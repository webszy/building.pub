import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import { eq } from 'drizzle-orm'
import { applyTestMigrations, createTestDatabase, migrationFiles } from '../../../scripts/test-database.ts'
import { submissions, users } from '../../database/schema/index.ts'
import { getSubmission, listSubmissions } from '../../services/submissions.ts'
import { createSubmitSession } from '../../../app/utils/submit-session.ts'
import { createAdminReviewSession } from '../../../app/utils/admin-review-session.ts'
import { slugFromName, type StructuredSubmissionRequest } from '../../../shared/submissions.ts'

interface TestEvent {
  headers: Record<string, string | undefined>
  web: { request: Request }
  context: { cloudflare: { env: Record<string, unknown> }, auth: () => { isAuthenticated: boolean, userId?: string } }
  status: number
  params: { id?: string }
  query: Record<string, string>
}

const globals = globalThis as unknown as Record<string, unknown>
globals.defineEventHandler = (handler: unknown) => handler
globals.getRequestHeader = globals.getHeader = (event: TestEvent, key: string) => event.headers[key.toLowerCase()]
globals.getRequestHost = () => 'building.pub'
globals.getRequestIP = () => '203.0.113.90'
globals.getRouterParam = (event: TestEvent, key: 'id') => event.params[key]
globals.getQuery = (event: TestEvent) => event.query
globals.setResponseHeader = () => {}
globals.setResponseStatus = (event: TestEvent, status: number) => { event.status = status }

// Authentication facts are synthetic; keep requireAdmin and its D1 role lookup
// real. Supply only the matching subject for the upstream write check.
const clerkHooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@clerk/nuxt/server') {
      return { url: 'data:text/javascript,export function clerkClient(){return {users:{getUser:async id=>({id})}}}', shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const post = (await import('./index.post.ts')).default
const metadataPost = (await import('../metadata/extract.post.ts')).default
const approve = (await import('../admin/submissions/[id]/approve.post.ts')).default
const reject = (await import('../admin/submissions/[id]/reject.post.ts')).default
const detail = (await import('../admin/submissions/[id].get.ts')).default
const list = (await import('../admin/submissions/index.get.ts')).default
const publicProjects = (await import('../projects/index.get.ts')).default
const addBuilder = (await import('../admin/builder-submissions/index.post.ts')).default
const reviewBuilder = (await import('../admin/builder-submissions/[id].post.ts')).default
const builderQueue = (await import('../admin/builder-submissions/index.get.ts')).default
const addProject = (await import('../admin/submissions/index.post.ts')).default
const credit = (await import('../admin/attributions.post.ts')).default
const resources = (await import('../admin/resources.get.ts')).default
const directory = (await import('../builders/index.get.ts')).default
const webSubmit = (await import('./web.post.ts')).default
const receipt = (await import('./receipt.post.ts')).default
const mine = (await import('./mine.get.ts')).default
const feedback = (await import('../admin/follow-up.post.ts')).default
clerkHooks.deregister()
const now = new Date('2026-11-07T00:00:00Z')

function event(body: unknown, binding?: unknown, options: { admin?: boolean, id?: string, url?: string, raw?: string } = {}): TestEvent {
  return {
    headers: { 'content-type': 'application/json', origin: 'https://building.pub', 'cf-connecting-ip': '203.0.113.90' },
    web: { request: new Request(options.url ?? 'https://building.pub/api/submissions', { method: 'POST', body: options.raw ?? JSON.stringify(body) }) },
    context: {
      cloudflare: { env: { ...(binding ? { DB: binding } : {}), METADATA_RATE_LIMITER: { limit: async () => ({ success: true }) } } },
      auth: () => options.admin ? { isAuthenticated: true, userId: 'clerk_test_admin' } : { isAuthenticated: false },
    },
    status: 200,
    params: { id: options.id },
    query: { status: 'pending' },
  }
}
function handlerEvent(input: TestEvent): Parameters<typeof post>[0] { return input as never }
async function admin(binding: ReturnType<typeof createTestDatabase>) {
  await binding.database.insert(users).values({ id: 'admin-local', clerkUserId: 'clerk_test_admin', role: 'admin', createdAt: now, updatedAt: now, lastSeenAt: now })
}
const body: StructuredSubmissionRequest = {
  projectUrl: 'https://example.com/edited/?utm_source=visitor',
  name: 'Final user name & 中文 🚀', tagline: 'Edited tagline', description: 'User-final <description> & "quotes"',
  logoUrl: 'https://example.com/icon.png?a=1&b=2', previewImageUrl: 'https://example.com/og.png', category: 'Design', stage: 'Launched',
}

test('the generated migration preserves a URL-only row and all Project/Billing definitions and data', async () => {
  const db = createTestDatabase(migrationFiles.slice(0, 3))
  try {
    db.sqlite.exec(`INSERT INTO submissions(id,url,normalized_url,status,submitted_at) VALUES('legacy','https://legacy.example','https://legacy.example/','pending',1794009600)`)
    db.sqlite.exec(`INSERT INTO billing_products(id,code,name,product_kind,active,created_at,updated_at) VALUES('billing-sentinel','sentinel','Sentinel','credit_pack',1,1794009600,1794009600)`)
    const unchanged = () => db.sqlite.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name != 'submissions' ORDER BY type,name").all()
    const before = unchanged()
    applyTestMigrations(db.sqlite, migrationFiles.slice(3, 4))
    assert.deepEqual(unchanged(), before)
    assert.equal(db.sqlite.prepare('SELECT name FROM billing_products WHERE id = ?').get('billing-sentinel')?.name, 'Sentinel')
    applyTestMigrations(db.sqlite, migrationFiles.slice(4))
    const legacy = await getSubmission(db.database, 'legacy')
    assert.equal(legacy.name, null)
    assert.equal(legacy.category, null)
    const session = createAdminReviewSession()
    session.applyDetail(session.open('legacy')!, legacy)
    assert.equal(session.state.form.websiteUrl, 'https://legacy.example')
    assert.equal(session.state.form.name, '')
    assert.equal(session.beginApprove(), 'legacy')
    assert.deepEqual(db.sqlite.prepare('PRAGMA foreign_key_check').all(), [])
  }
  finally { db.close() }
})

test('the actual Submission handler persists structured fields with fixed pending ownership and returns a real receipt', async () => {
  const db = createTestDatabase()
  try {
    const forged = event({ adultTermsAccepted: true, ...body, status: 'approved', reviewedBy: 'attacker', reviewedAt: 'now', projectId: 'attacker', publishedAt: 'now', role: 'admin' }, db.binding)
    assert.equal((await post(handlerEvent(forged))).success, false)
    assert.equal(forged.status, 400)
    assert.equal((await db.database.select().from(submissions)).length, 0)
    const request = event({ ...body, adultTermsAccepted: true }, db.binding)
    const result = await post(handlerEvent(request))
    assert.equal(request.status, 201)
    assert.equal(result.success, true)
    if (!result.success) return
    assert.match(result.data.id, /^[\da-f-]{36}$/i)
    const saved = await getSubmission(db.database, result.data.id)
    assert.equal(saved.status, 'pending')
    assert.equal(saved.projectId, null)
    assert.equal(saved.reviewedAt, null)
    assert.equal(saved.reviewedBy, null)
    assert.equal(saved.url, body.projectUrl)
    assert.equal(saved.normalizedUrl, 'https://example.com/edited')
    for (const key of ['name', 'tagline', 'description', 'logoUrl', 'previewImageUrl', 'category', 'stage'] as const) assert.equal(saved[key], body[key])
    const listed = await listSubmissions(db.database, { status: 'pending', page: 1, pageSize: 20 })
    assert.equal(listed.submissions[0]?.description, body.description)
  }
  finally { db.close() }
})

test('Metadata → editable Draft → actual API → isolated D1 adapter → Admin → public Projects', async () => {
  const db = createTestDatabase()
  const originalFetch = globalThis.fetch
  try {
    await admin(db)
    globalThis.fetch = async () => new Response('<title>Original &amp; title</title><meta name="description" content="Original description"><meta property="og:image" content="/og.png"><link rel="icon" href="/icon.png">', { headers: { 'content-type': 'text/html' } })
    let writes = 0
    const session = createSubmitSession({
      extract: async url => metadataPost(handlerEvent(event({ url }, db.binding))),
      submit: async payload => { writes++; return post(handlerEvent(event({ ...payload, adultTermsAccepted: true }, db.binding))) },
    })
    session.update('projectUrl', 'https://example.com/entered')
    await session.extract()
    assert.equal(session.state.step, 'process')
    assert.equal(session.state.draft.name, 'Original & title')
    assert.equal(session.state.draft.logoUrl, 'https://example.com/icon.png')
    assert.equal(session.state.draft.previewImageUrl, 'https://example.com/og.png')
    assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM submissions').get()?.n, 0)
    for (const [key, value] of Object.entries(body)) session.update(key as keyof typeof body, value ?? '')
    await session.submit()
    assert.equal(writes, 1)
    assert.equal(session.state.step, 'done')
    const confirmed = session.state.confirmed
    assert.ok(confirmed)
    assert.equal(confirmed.name, body.name)
    const publicBefore = await publicProjects(handlerEvent(event({}, db.binding)))
    assert.equal(publicBefore.success && publicBefore.data.total, 0)
    const listing = await list(handlerEvent(event({}, db.binding, { admin: true })))
    assert.equal(listing.success && listing.data.submissions[0]?.name, body.name)
    const loaded = await detail(handlerEvent(event({}, db.binding, { admin: true, id: confirmed.id })))
    assert.equal(loaded.success, true)
    if (!loaded.success) return
    const review = createAdminReviewSession()
    review.applyDetail(review.open(confirmed.id)!, loaded.data)
    assert.equal(review.state.form.description, body.description)
    assert.equal(review.state.form.category, body.category)
    assert.equal(review.state.form.stage, body.stage)
    review.state.form.name = 'Admin edited final name'
    review.state.form.slug = slugFromName(review.state.form.name)!
    review.state.form.tagline = 'Admin final tagline'
    const reviewId = review.beginApprove()
    const approved = await approve(handlerEvent(event({ ...review.state.form }, db.binding, { admin: true, id: reviewId! })))
    assert.equal(approved.success, true)
    const saved = await getSubmission(db.database, confirmed.id)
    assert.equal(saved.status, 'approved')
    assert.equal(saved.reviewedBy, 'admin-local')
    assert.ok(saved.projectId)
    const published = await publicProjects(handlerEvent(event({}, db.binding)))
    assert.equal(published.success, true)
    if (!published.success) return
    assert.equal(published.data.total, 1)
    assert.equal(published.data.projects[0]?.name, 'Admin edited final name')
    assert.equal(published.data.projects[0]?.tagline, 'Admin final tagline')
    assert.equal(published.data.projects[0]?.description, body.description)
    assert.equal(published.data.projects[0]?.previewImageUrl, body.previewImageUrl)
    assert.equal(published.data.projects[0]?.publishedAt != null, true)
  }
  finally { globalThis.fetch = originalFetch; db.close() }
})

test('legacy URL-only submissions can still be manually completed and approved; rejected/pending remain private', async () => {
  const db = createTestDatabase()
  try {
    await admin(db)
    for (const path of ['legacy', 'rejected', 'pending']) {
      const response = await post(handlerEvent(event({ adultTermsAccepted: true, projectUrl: `https://legacy.example/${path}` }, db.binding)))
      assert.equal(response.success, true)
      if (!response.success) return
      const id = response.data.id
      if (path === 'rejected') {
        const result = await reject(handlerEvent(event({}, db.binding, { id, admin: true })))
        assert.equal(result.success, true)
      }
      if (path === 'legacy') {
        const saved = await getSubmission(db.database, id)
        const review = createAdminReviewSession()
        review.applyDetail(review.open(id)!, saved)
        assert.equal(review.state.form.name, '')
        Object.assign(review.state.form, { name: 'Legacy completed', slug: 'legacy-completed' })
        const result = await approve(handlerEvent(event({ ...review.state.form }, db.binding, { id, admin: true })))
        assert.equal(result.success, true)
      }
    }
    const publicResult = await publicProjects(handlerEvent(event({}, db.binding)))
    assert.equal(publicResult.success && publicResult.data.total, 1)
    assert.equal(publicResult.success && publicResult.data.projects[0]?.name, 'Legacy completed')
  }
  finally { db.close() }
})

test('same-URL concurrent submissions retain the existing pending unique-index protection', async () => {
  const db = createTestDatabase()
  try {
    const requests = [event({ ...body, adultTermsAccepted: true }, db.binding), event({ ...body, adultTermsAccepted: true, projectUrl: 'https://example.com/edited?utm_source=other' }, db.binding)]
    const results = await Promise.all(requests.map(input => post(handlerEvent(input))))
    assert.deepEqual(requests.map(input => input.status).sort(), [201, 409])
    assert.equal(results.filter(result => result.success).length, 1)
    assert.ok(results.some(result => !result.success && result.code === 'ALREADY_PENDING'))
    assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM submissions WHERE status = 'pending'").get()?.n, 1)
  }
  finally { db.close() }
})

test('invalid structured fields, oversized bodies, missing bindings and failed inserts never return success', async (t) => {
  const db = createTestDatabase()
  try {
    for (const [name, payload, binding, expected, raw] of [
      ['partial draft', { projectUrl: body.projectUrl, tagline: 'cannot silently drop' }, db.binding, 400],
      ['invalid image', { ...body, logoUrl: 'javascript:alert(1)' }, db.binding, 400],
      ['missing age and terms', body, db.binding, 400],
      ['unconfirmed age and terms', { ...body, adultTermsAccepted: false }, db.binding, 400],
      ['missing binding', { ...body, adultTermsAccepted: true }, undefined, 503],
      ['body over 8192 bytes', body, db.binding, 413, JSON.stringify({ ...body, pad: '😀'.repeat(3000) })],
    ] as const) {
      await t.test(name, async () => {
        const request = event(payload, binding, { raw })
        const result = await post(handlerEvent(request))
        assert.equal(request.status, expected)
        assert.equal(result.success, false)
      })
    }
    db.sqlite.exec("CREATE TRIGGER fail_submission BEFORE INSERT ON submissions BEGIN SELECT RAISE(ABORT, 'forced-test-failure'); END")
    const request = event({ ...body, adultTermsAccepted: true }, db.binding)
    const failed = await post(handlerEvent(request))
    assert.equal(request.status, 500)
    assert.equal(failed.success, false)
    assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM submissions').get()?.n, 0)
  }
  finally { db.close() }
})

test('anonymous and ordinary users cannot read or review stored structured details', async () => {
  const db = createTestDatabase()
  try {
    await admin(db)
    const created = await post(handlerEvent(event({ ...body, adultTermsAccepted: true }, db.binding)))
    if (!created.success) assert.fail('creation failed')
    const anonymous = event({}, db.binding, { id: created.data.id })
    const denied = await detail(handlerEvent(anonymous))
    assert.equal(anonymous.status, 401)
    assert.equal(denied.success, false)
    await db.database.update(users).set({ role: 'user' }).where(eq(users.id, 'admin-local'))
    const ordinary = event({}, db.binding, { id: created.data.id, admin: true })
    const forbidden = await approve(handlerEvent(ordinary))
    assert.equal(ordinary.status, 403)
    assert.equal(forbidden.success, false)
    assert.equal((await db.database.select().from(submissions))[0]?.status, 'pending')
  }
  finally { db.close() }
})

const profile = { slug: 'studio', name: 'Studio', type: 'Team', githubUrl: 'https://github.com/Studio/' }
const author = { profile, sourceUrl: 'https://source.example', evidence: 'private proof' }
const draft = { ...body, websiteUrl: body.projectUrl, slug: 'first', kind: 'CLI', reviewNote: 'private note' }

test('joint intake, independent review, explicit publication, duplicate and failed credits', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await admin(db)
  const request = (payload: unknown, id?: string) => handlerEvent(event(payload, db.binding, { admin: true, id }))
  const created = await post(handlerEvent(event({ ...body, adultTermsAccepted: true, kind: 'CLI', author }, db.binding)))
  assert.ok(created.success)
  assert.equal(Object.hasOwn(created.data, 'author'), false)
  const queue = await builderQueue(request({}))
  assert.ok(queue.success)
  const candidate = queue.data.items[0]!
  assert.equal(candidate.projectSubmissionId, created.data.id)
  assert.equal((await getSubmission(db.database, created.data.id)).kind, 'CLI')
  const conflict = await addBuilder(request({ ...author, profile: { ...profile, slug: 'alias', githubUrl: 'https://github.com/studio' } }))
  assert.equal(!conflict.success && conflict.code, 'BUILDER_CONFLICT')
  const approved = await approve(request(draft, created.data.id))
  assert.ok(approved.success)
  const projectId = approved.data.projectId
  assert.deepEqual((await publicProjects(request({}))).data?.projects[0]?.builders, [])
  const edit = { action: 'approve', profile: { ...profile, name: 'Edited', publishedAt: 1 }, reviewNote: 'internal' }
  const saved = await reviewBuilder(request(edit, candidate.id))
  assert.ok(saved.success)
  const builderId = saved.data.builderId
  assert.ok(builderId)
  assert.equal((await directory(request({}))).data?.total, 0)
  assert.equal((await reviewBuilder(request(edit, candidate.id))).success, false)
  assert.equal((await approve(request(draft, created.data.id))).success, false)
  const verify = { action: 'verify', builderId, projectId, evidence: author.evidence }
  assert.equal((await credit(request({ ...verify, evidence: '' }))).success, false)
  db.sqlite.exec("CREATE TRIGGER fail_publish BEFORE UPDATE ON builders BEGIN SELECT RAISE(ABORT,'fail publish'); END")
  assert.equal((await credit(request(verify))).success, false)
  assert.equal(db.sqlite.prepare('select count(*) as n from project_builders').get()?.n, 0)
  db.sqlite.exec('DROP TRIGGER fail_publish')
  assert.equal((await credit(request(verify))).success, true)
  assert.equal((await credit(request(verify))).success, true)
  const published = await directory(request({}))
  assert.equal(published.data?.builders[0]?.name, 'Edited')
  assert.equal(published.data?.builders[0]?.claimStatus, 'unclaimed')
  assert.equal(published.data?.builders[0]?.projectCount, 1)
  const works = await publicProjects(request({}))
  assert.equal(works.data?.projects[0]?.builders[0]?.id, builderId)
  assert.doesNotMatch(JSON.stringify([works, published]), /private proof|private note|source.example|internal|verifiedBy/)
  const next = await post(handlerEvent(event({ adultTermsAccepted: true, projectUrl: 'https://two.example', author: { builderId, evidence: 'byline' } }, db.binding)))
  assert.ok(next.success)
  assert.equal((await getSubmission(db.database, next.data.id)).suggestedBuilderId, builderId)
  const work = await approve(request({ ...draft, websiteUrl: 'https://two.example', slug: 'two' }, next.data.id))
  assert.ok(work.success)
  assert.equal((await credit(request({ ...verify, projectId: work.data.projectId }))).success, true)
  assert.equal((await directory(request({}))).data?.builders[0]?.projectCount, 2)
  assert.equal((await credit(request({ ...verify, action: 'unlink' }))).success, true)
  assert.equal((await directory(request({}))).data?.builders[0]?.projectCount, 1)
  assert.deepEqual(db.sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('admin intake can resolve alternate entries, keep namesakes separate, reject and reuse existing resources', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await admin(db)
  const request = (payload: unknown, id?: string) => handlerEvent(event(payload, db.binding, { admin: true, id }))
  const intake = await addProject(request(body))
  assert.ok(intake.success)
  const work = await approve(request(draft, intake.data.id))
  assert.ok(work.success)
  const projectId = work.data.projectId
  const alternate = await addProject(request({ projectUrl: 'https://store.example/app' }))
  assert.ok(alternate.success)
  assert.equal((await approve(request({ existingProjectId: projectId }, alternate.data.id))).success, true)
  const repeated = await post(handlerEvent(event({ adultTermsAccepted: true, projectUrl: 'https://store.example/app/?utm_source=again' }, db.binding)))
  assert.equal(!repeated.success && repeated.code, 'URL_TAKEN')
  const builder = await addBuilder(request({ ...author, projectId }))
  assert.ok(builder.success)
  const result = await reviewBuilder(request({ action: 'approve' }, builder.data.id))
  assert.ok(result.success)
  const builderId = result.data.builderId
  assert.equal((await credit(request({ action: 'verify', builderId, projectId, evidence: 'confirmed' }))).success, true)
  for (const action of ['approve', 'reject']) {
    const alias = await addBuilder(request({ ...author, profile: { name: profile.name, type: 'Team', slug: 'alias-' + action } }))
    assert.ok(alias.success)
    const review = await reviewBuilder(request({ action, existingBuilderId: builderId, reviewNote: 'editor only' }, alias.data.id))
    assert.ok(review.success)
    assert.equal(review.data.reviewNote, 'editor only')
    assert.equal(review.data.builderId, action === 'reject' ? null : builderId)
  }
  const snapshot = await resources(request({}))
  assert.equal(snapshot.data?.works.length, 1)
  assert.equal(snapshot.data?.profiles.length, 1)
  assert.equal(snapshot.data?.credits[0]?.verifiedBy, 'admin-local')
  assert.equal(db.sqlite.prepare('select count(*) as n from users').get()?.n, 1)
})

test('ordinary users cannot read, approve or publish through any admin intake handler', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await db.database.insert(users).values({ id: 'u', clerkUserId: 'clerk_test_admin', role: 'user', createdAt: now, updatedAt: now, lastSeenAt: now })
  for (const handler of [addProject, approve, reject, addBuilder, reviewBuilder, builderQueue, resources, credit]) {
    const input = event({ ...author, ...body, action: 'verify', builderId: 'b', projectId: 'p', role: 'admin' }, db.binding, { admin: true })
    await handler(handlerEvent(input))
    assert.equal(input.status, 403)
  }
  assert.equal(db.sqlite.prepare('select count(*) as n from submissions').get()?.n, 0)
  assert.equal(db.sqlite.prepare('select count(*) as n from builder_submissions').get()?.n, 0)
})

test('a failed paired submission or approval rolls back both writes', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await admin(db)
  db.sqlite.exec("CREATE TRIGGER fail_pair BEFORE INSERT ON builder_submissions BEGIN SELECT RAISE(ABORT,'fail'); END")
  assert.equal((await post(handlerEvent(event({ ...body, adultTermsAccepted: true, author }, db.binding)))).success, false)
  assert.equal(db.sqlite.prepare('select count(*) as n from submissions').get()?.n, 0)
  db.sqlite.exec("DROP TRIGGER fail_pair; CREATE TRIGGER fail_review BEFORE UPDATE ON builder_submissions BEGIN SELECT RAISE(ABORT,'fail'); END")
  const intake = await addBuilder(handlerEvent(event(author, db.binding, { admin: true })))
  assert.ok(intake.success)
  assert.equal((await reviewBuilder(handlerEvent(event({ action: 'approve' }, db.binding, { admin: true, id: intake.data.id })))).success, false)
  assert.equal(db.sqlite.prepare('select count(*) as n from builders').get()?.n, 0)
  assert.equal(db.sqlite.prepare('select status from builder_submissions').get()?.status, 'pending')
})

test('Web receipt handlers derive two account identities only from Clerk and D1', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  for (const id of ['first', 'second']) {
    await db.database.insert(users).values({ id, clerkUserId: 'clerk-' + id, role: 'user', createdAt: now, updatedAt: now, lastSeenAt: now })
  }
  const as = (name: string, payload: unknown) => {
    const input = event(payload, db.binding)
    input.context.auth = () => ({ isAuthenticated: true, userId: 'clerk-' + name })
    return handlerEvent(input)
  }
  for (const name of ['first', 'second']) {
    const project = { ...body, projectUrl: 'https://accounts.example/' + name }
    const intake = { batchId: crypto.randomUUID(), codes: [], relationship: 'creator', adultTermsAccepted: true, project }
    const forged = await webSubmit(as(name, { ...intake, project: { ...project, submittedBy: 'admin', status: 'approved' } }))
    assert.equal(!forged.success && forged.code, 'INVALID_BODY')
    assert.equal((await db.database.select().from(submissions).where(eq(submissions.url, project.projectUrl))).length, 0)
    const response = await webSubmit(as(name, intake))
    assert.ok(response.success)
    assert.equal(response.data.guest, false)
    const id = response.data.receipts[0]!.id
    const own = await mine(as(name, {}))
    assert.ok(own.success)
    assert.deepEqual(own.data.map(item => item.id), [id])
    const read = { id, action: 'read' }
    assert.equal((await receipt(as(name, read))).data?.status, 'pending')
    const other = name === 'first' ? 'second' : 'first'
    for (const action of ['read', 'withdraw', 'supplement']) {
      const payload = { action, id, revision: 0, reply: 'unauthorized' }
      assert.equal((await receipt(as(other, payload))).success, false)
      assert.equal((await receipt(handlerEvent(event(payload, db.binding)))).success, false)
    }
    assert.equal((await feedback(as(name, { id, revision: 0, action: 'request', feedback: 'No' }))).success, false)
    assert.equal((await getSubmission(db.database, id)).submittedBy, name)
  }
  assert.equal((await mine(handlerEvent(event({}, db.binding)))).success, false)
  for (const origin of [undefined, 'https://other.example']) {
    const input = event({}, db.binding)
    input.headers.origin = origin
    await webSubmit(handlerEvent(input))
    assert.equal(input.status, 403)
  }
})

test('A verified personal credit alone never publishes its profile', async (t) => {
  const db = createTestDatabase()
  t.after(db.close)
  await admin(db)
  const codes = ['a'.repeat(64), 'b'.repeat(64)]
  const accepted = await webSubmit(handlerEvent(event({
    relationship: 'creator', adultTermsAccepted: true, codes, batchId: crypto.randomUUID(), project: body,
    author: { profile: { name: 'Early', type: 'Person', slug: 'early', headline: 'Maker' },
      sourceUrl: 'https://early.example', evidence: 'Maker page', evidenceUrl: 'https://early.example/work' },
  }, db.binding)))
  assert.ok(accepted.success)
  const pid = accepted.data.receipts[0]!.id
  const bid = accepted.data.receipts[1]!.id
  const review = (data: unknown, id?: string) => handlerEvent(event(data, db.binding, { admin: true, id }))
  const check = async () => (await receipt(handlerEvent(event({ id: bid, code: codes[1], action: 'read' }, db.binding)))).data
  const person = await reviewBuilder(review({ action: 'approve', feedback: 'Profile accepted', reviewNote: 'private' }, bid))
  assert.ok(person.success)
  assert.equal((await check())?.feedback, 'Profile accepted')
  assert.equal((await check())?.publicPath, null)
  const work = await approve(review({ ...body, slug: 'first', websiteUrl: body.projectUrl }, pid))
  assert.ok(work.success)
  assert.equal((await check())?.publicPath, null)
  const verified = await credit(review({ action: 'verify', projectId: work.data.projectId, builderId: person.data.builderId, evidence: 'confirmed', publicSource: 'https://early.example/work' }))
  assert.ok(verified.success)
  assert.equal((await check())?.publicPath, null)
  assert.equal((await check())?.credited, true)
  assert.deepEqual((await publicProjects(review({}))).data?.projects[0]?.builders, [])
  db.sqlite.exec('update projects set published_at=null')
  assert.equal((await check())?.publicPath, null)
  assert.equal((await check())?.credited, false)
})
