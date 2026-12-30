import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { createTestDatabase } from './test-database.ts'
import { agentJobs, builderSubmissions, submissions } from '../server/database/schema/index.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'
import { afterReview, maintainNotifications } from '../server/services/publication-email.ts'
import { addSubmissionEmail } from '../server/services/submission-email.ts'
import { approveSubmission } from '../server/services/submissions.ts'
import { publication } from '../server/services/publication.ts'

// Keep the actual D1 role check and credit reservation release. No external Clerk calls.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@clerk/nuxt/server') {
      return { url: 'data:text/javascript,export function clerkClient(){throw new Error("External call")}', shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const { verifyProjectBuilder, unlinkProjectBuilder } = await import('../server/services/builder-admin.ts')
hooks.deregister()

function fixture(t) {
  const { database: db, binding, sqlite, close } = createTestDatabase()
  t.after(close)
  sqlite.exec(`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values('a','editor','admin',1,1,1);
    insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values('p','work','Work','https://p.example','https://p.example/','Design','Building',1,1,1),
          ('q','other','Other','https://q.example','https://q.example/','Design','Building',1,1,1);
    insert into builders(type,id,slug,name,published_at,created_at) values('Team','b','maker','Maker',1,1),('Team','c','different','Different',1,1);
    insert into project_builders(project_id,builder_id,verified_at) values('q','b',1);`)
  const admin = { context: { cloudflare: { env: {
    DB: binding, APP_URL: 'https://site.example', PUBLICATION_EMAIL_ENABLED: 'true',
    PUBLICATION_EMAIL_FROM: 'notice@site.example', PUBLICATION_EMAIL: { send: assert.fail },
    INTAKE_QUEUE: { async send() {} },
  } }, auth: () => ({ isAuthenticated: true, userId: 'editor' }) } }
  const id = crypto.randomUUID()
  const job = { id, key: id, operation: 'project', state: 'succeeded', payload: '{"projectId":"p","builderId":"b"}', created: 1 }
  return { db, admin, sqlite, id, job, read: () => getSubmissionResult(db, id) }
}

test('credit results require both approval and a currently public matching pair', async (t) => {
  const { db, admin, sqlite, id, job, read } = fixture(t)
  await db.insert(agentJobs).values({ ...job, credit: 'work:p' })
  await db.insert(submissions).values({ id, projectId: 'p', suggestedBuilderId: 'b', status: 'pending',
    url: 'https://p.example', normalizedUrl: 'https://p.example/', submittedAt: new Date() })
  assert.equal(await read(), 'waiting')
  await approveSubmission(db, { submissionId: id, existingProjectId: 'p', reviewerId: 'a', now: new Date() })
  assert.equal(await read(), 'waiting')
  await verifyProjectBuilder(admin, 'p', 'b')
  assert.deepEqual(await read(), { path: '/product/work' })
  const target = { kind: 'builder', target: 'b', confirmed: true }
  const { id: changeId } = await publication(db, 'a', { ...target, action: 'withdraw' })
  await publication(db, 'a', { ...target, action: 'approve', id: changeId })
  assert.equal(await read(), 'closed')
  const { id: restoreId } = await publication(db, 'a', { ...target, action: 'restore' })
  await publication(db, 'a', { ...target, action: 'approve', id: restoreId })
  sqlite.exec("update projects set slug='renamed' where id='p'")
  assert.deepEqual(await read(), { path: '/product/renamed' })
  await unlinkProjectBuilder(admin, 'p', 'b')
  assert.equal(await read(), 'closed')
  await verifyProjectBuilder(admin, 'p', 'c')
  assert.equal(await read(), 'closed')
})

test('verification of a different author clears the closed credit subscription', async (t) => {
  const { db, admin, sqlite, id, job, read } = fixture(t)
  await db.insert(agentJobs).values({ ...job, credit: 'work:p' })
  await db.insert(submissions).values({ id, projectId: 'p', suggestedBuilderId: 'b', status: 'pending',
    url: 'https://p.example', normalizedUrl: 'https://p.example/', submittedAt: new Date() })
  await addSubmissionEmail(db, id, { email: 'notice@p.example', confirmed: true }, 'local', 'active', admin.context.cloudflare.env)
  await approveSubmission(db, { submissionId: id, existingProjectId: 'p', reviewerId: 'a', now: new Date() })
  await afterReview(admin, { id })
  assert.equal(await read(), 'waiting')
  await verifyProjectBuilder(admin, 'p', 'c', { evidence: 'Different credit', publish: true })
  await afterReview(admin, { projectId: 'p', builderId: 'c' })
  assert.equal(await read(), 'closed')
  const row = sqlite.prepare('select state, email from submission_notifications where id=?').get(id)
  assert.equal(row.state, 'closed')
  assert.equal(row.email, null)
})

test('Web applications and previous authenticated jobs have no anonymous result', async (t) => {
  const { db, sqlite, id, job, read } = fixture(t)
  await db.insert(submissions).values({ id, projectId: 'p', status: 'approved',
    url: 'https://p.example', normalizedUrl: 'https://p.example/', submittedAt: new Date() })
  assert.equal(await read(), 'missing')
  sqlite.exec("insert into agent_tokens(id,owner,name,digest,scopes,created,expires) values('old','a','old','unused','[]',1,2)")
  await db.insert(agentJobs).values({ ...job, owner: 'a', tokenId: 'old', payload: '{}' })
  assert.equal(await read(), 'missing')
})

test('an existing profile with other works does not prove a newly proposed credit', async (t) => {
  const { db, admin, id, job, read } = fixture(t)
  await db.insert(agentJobs).values({ ...job, operation: 'builder', credit: 'work:p', payload: '{"projectId":"p"}' })
  await db.insert(builderSubmissions).values({ id, projectId: 'p', builderId: 'b', status: 'approved', slug: 'maker',
    profile: { name: 'Maker', type: 'Team' }, sourceUrl: 'https://p.example', submittedAt: new Date() })
  assert.equal(await read(), 'waiting')
  await verifyProjectBuilder(admin, 'p', 'b')
  assert.deepEqual(await read(), { path: '/builder/maker' })
  await unlinkProjectBuilder(admin, 'p', 'b')
  assert.equal(await read(), 'closed')
})

test('both joint result links follow the queue without exposing a failure reason', async (t) => {
  const { db, sqlite, job, read } = fixture(t)
  const builderResultId = crypto.randomUUID()
  await db.insert(agentJobs).values({ ...job, builderResultId, state: 'unsent', payload: '{"builder":{"name":"draft"}}' })
  assert.equal(await read(), 'waiting')
  assert.equal(await getSubmissionResult(db, builderResultId), 'waiting')
  sqlite.exec("update agent_jobs set state='failed', error='private', payload='invalid'")
  assert.equal(await read(), 'closed')
  assert.equal(await getSubmissionResult(db, builderResultId), 'closed')
})

test('first unpublished builder waiting for a specific work closes when another author wins', async (t) => {
  const { db, admin, sqlite, id, job, read } = fixture(t)
  sqlite.exec("insert into builders(type,id,slug,name,created_at) values('Team','d','first','First',1)")
  await db.insert(agentJobs).values({ ...job, operation: 'builder', credit: 'work:p', payload: '{"projectId":"p"}' })
  await db.insert(builderSubmissions).values({ id, projectId: 'p', status: 'pending', slug: 'first',
    profile: { name: 'First', type: 'Team' }, sourceUrl: 'https://p.example', submittedAt: new Date() })
  await addSubmissionEmail(db, id, { email: 'notice@p.example', confirmed: true }, 'local', 'active', admin.context.cloudflare.env)
  sqlite.exec("update builder_submissions set status='approved', builder_id='d'")
  await afterReview(admin, { id })
  assert.equal(await read(), 'waiting')
  await verifyProjectBuilder(admin, 'p', 'c', { evidence: 'Different credit', publish: true })
  await afterReview(admin, { projectId: 'p', builderId: 'c' })
  assert.equal(await read(), 'closed')
  const row = sqlite.prepare('select state, email from submission_notifications where id=?').get(id)
  assert.equal(row.state, 'closed')
  assert.equal(row.email, null)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
})

test('approved work reservations expire without disturbing valid pending applications or general first works', async (t) => {
  const { db, admin, sqlite, id, job, read } = fixture(t)
  sqlite.exec("insert into builders(type,id,slug,name,created_at) values('Team','d','first','First',1)")
  await db.insert(agentJobs).values({ ...job, operation: 'builder', credit: 'work:p', payload: '{"projectId":"p"}' })
  await db.insert(builderSubmissions).values({ id, projectId: 'p', status: 'pending', slug: 'first',
    profile: { name: 'First', type: 'Team' }, sourceUrl: 'https://p.example', submittedAt: new Date() })
  const env = admin.context.cloudflare.env
  await addSubmissionEmail(db, id, { email: 'notice@p.example', confirmed: true }, 'local', 'active', env)
  await maintainNotifications(db, env)
  const reservation = () => sqlite.prepare('select credit from agent_jobs where id=?').get(id).credit
  assert.equal(reservation(), 'work:p')
  sqlite.exec("update builder_submissions set status='approved', builder_id='d', reviewed_at=unixepoch()")
  await maintainNotifications(db, env)
  assert.equal(reservation(), 'work:p')
  assert.equal(await read(), 'waiting')
  sqlite.exec('update builder_submissions set reviewed_at=1; update submission_notifications set updated_at=1')
  await maintainNotifications(db, env)
  assert.equal(reservation(), null)
  assert.equal(await read(), 'closed')
  assert.equal(sqlite.prepare('select state from submission_notifications where id=?').get(id).state, 'closed')
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
  const general = crypto.randomUUID()
  await db.insert(agentJobs).values({ ...job, id: general, key: general, operation: 'builder', payload: '{}' })
  await db.insert(builderSubmissions).values({ id: general, builderId: 'd', status: 'approved', slug: 'first',
    profile: { name: 'First', type: 'Team' }, sourceUrl: 'https://p.example', submittedAt: new Date() })
  assert.equal(await getSubmissionResult(db, general), 'waiting')
  await verifyProjectBuilder(admin, 'p', 'd', { evidence: 'Specific pair', publish: true })
  assert.deepEqual(await getSubmissionResult(db, general), { path: '/builder/first' })
})

test('an approved profile invitation closes only on removal of its last public work', async (t) => {
  const { db, admin, sqlite, id, job, read } = fixture(t)
  await db.insert(agentJobs).values({ ...job, operation: 'builder', payload: '{}' })
  await db.insert(builderSubmissions).values({ id, status: 'pending', slug: 'maker',
    profile: { name: 'Maker', type: 'Team' }, sourceUrl: 'https://p.example', submittedAt: new Date() })
  await addSubmissionEmail(db, id, { email: 'notice@p.example', confirmed: true }, 'local', 'active', admin.context.cloudflare.env)
  sqlite.exec("update builder_submissions set status='approved', builder_id='b'")
  await afterReview(admin, { id })
  const status = () => sqlite.prepare('select state from submission_notifications where id=?').get(id).state
  await verifyProjectBuilder(admin, 'p', 'b')
  await unlinkProjectBuilder(admin, 'p', 'b')
  assert.deepEqual(await read(), { path: '/builder/maker' })
  assert.equal(status(), 'waiting')
  await unlinkProjectBuilder(admin, 'q', 'b')
  assert.equal(status(), 'closed')
  assert.equal(await read(), 'closed')
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
  await verifyProjectBuilder(admin, 'p', 'b')
  assert.deepEqual(await read(), { path: '/builder/maker' })
  assert.equal(status(), 'closed')
})
