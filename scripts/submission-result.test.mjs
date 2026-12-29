import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { createTestDatabase } from './test-database.ts'
import { agentJobs, builderSubmissions, submissions } from '../server/database/schema/index.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'
import { afterReview } from '../server/services/publication-email.ts'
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
    insert into builders(id,slug,name,published_at,created_at) values('b','maker','Maker',1,1),('c','different','Different',1,1);
    insert into project_builders(project_id,builder_id,verified_at) values('q','b',1);`)
  const admin = { context: { cloudflare: { env: { DB: binding } }, auth: () => ({ isAuthenticated: true, userId: 'editor' }) } }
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
  await addSubmissionEmail(db, id, { email: 'notice@p.example', confirmed: true }, 'local', 'active')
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
