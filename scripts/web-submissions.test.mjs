import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { createTestDatabase, migrationFiles, applyTestMigrations } from './test-database.ts'
import { submitWeb, publicMatch, selectedWork } from '../server/services/web-submissions.ts'
import { followReceipt, reviewContext, reviewFollowUp } from '../server/services/web-progress.ts'
import { approveSubmission, rejectSubmission } from '../server/services/submissions.ts'
import { reviewBuilderSubmission } from '../server/services/builder-submissions.ts'
import { getPublishedBuilderBySlug } from '../server/services/builders.ts'
import { discover } from '../server/services/discover.ts'

const token = () => randomBytes(32).toString('hex')
const project = { name: 'One', category: 'Design', stage: 'Building', projectUrl: 'https://site.example/one' }
const profile = { name: 'Example', slug: 'example', type: 'Team', headline: 'Making things', websiteUrl: 'https://studio.example/' }
const proof = { evidence: 'Showcase', evidenceUrl: 'https://site.example/proof' }
const author = { profile, sourceUrl: profile.websiteUrl, ...proof }
const guest = data => ({ batchId: crypto.randomUUID(), codes: [token()], relationship: 'creator', ...data })
const joint = () => guest({ project, author, codes: [token(), token()], contact: 'private@example.org' })
const admin = 'editor'
function fixture(t) {
  const { database: db, sqlite, close } = createTestDatabase()
  t.after(close)
  const send = input => submitWeb(db, null, input, 'test')
  const view = (id, code, changes) => followReceipt(db, null, { action: 'read', id, code, ...changes })
  const approve = (submissionId, revision = 0) => approveSubmission(db, {
    submissionId, revision, reviewerId: admin, now: new Date(), reviewNote: 'internal only',
    draft: { ...project, slug: 'one', websiteUrl: project.projectUrl },
  })
  const feed = async () => (await discover(db, { seed: 'v02' })).projects
  return { db, sqlite, send, view, approve, feed }
}

test('0009 leaves anonymous history and existing verified credits intact, no retroactive ID access', async (t) => {
  const { sqlite, database, close } = createTestDatabase(migrationFiles.slice(0, 9))
  t.after(close)
  sqlite.exec(`insert into submissions(id,url,normalized_url,status,submitted_at) values('old','https://old.example','https://old.example/','pending',1);
    insert into projects(id,slug,name,website_url,normalized_url,stage,category,published_at,created_at,updated_at) values('p','old','Old','https://a.example','https://a.example/','Building','Design',1,1,1);
    insert into builders(id,slug,name,published_at,created_at) values('b','old','Old',1,1);
    insert into project_builders(project_id,builder_id,verified_at) values('p','b',1);`)
  applyTestMigrations(sqlite, migrationFiles.slice(9))
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal((await getPublishedBuilderBySlug(database, 'old')).projects[0].id, 'p')
  assert.equal(sqlite.prepare('select status from submissions where id=?').get('old').status, 'pending')
  await assert.rejects(followReceipt(database, null, { action: 'read', id: 'old' }), { code: 'NOT_FOUND' })
})

test('guest-only project, exact URL alias, separate paths, exposure eligibility and removal', async (t) => {
  const { send, view, sqlite, feed, approve, db } = fixture(t)
  const request = guest({ project })
  const results = await Promise.all([send(request), send(request)])
  assert.equal(results.filter(r => !r.replay).length, 1)
  const id = results[0].receipts[0].id
  assert.equal(results[1].receipts[0].id, id)
  assert.deepEqual(await feed(), [])
  assert.equal(await publicMatch(db, project.projectUrl), null)
  assert.equal((await view(id, request.codes[0])).publicPath, null)
  await approve(id)
  const publicRow = await publicMatch(db, project.projectUrl + '/?utm_source=test')
  assert.equal(publicRow.slug, 'one')
  assert.equal((await selectedWork(db, publicRow.id)).slug, 'one')
  assert.equal(await publicMatch(db, 'https://site.example/two'), null)
  assert.equal((await feed())[0].builder, null)
  const approved = await view(id, request.codes[0])
  assert.equal(approved.publicPath, '/product/one')
  assert.ok(!JSON.stringify(approved).includes('internal only'))
  assert.equal(sqlite.prepare('select count(*) n from builders').get().n, 0)
  assert.equal(sqlite.prepare('select count(*) n from users').get().n, 0)
  sqlite.exec('update projects set published_at=null')
  assert.equal(await selectedWork(db, publicRow.id), null)
  assert.deepEqual(await feed(), [])
  assert.equal((await view(id, request.codes[0])).publicPath, null)
})

test('atomic joint intake, private per-item proof, retry after rollback and scoped supplement', async (t) => {
  const { send, view, sqlite, db, approve } = fixture(t)
  const input = joint()
  sqlite.exec("create trigger fail_pair before insert on web_receipts when new.position=1 begin select raise(abort,'broken'); end")
  await assert.rejects(send(input))
  for (const table of ['web_receipts', 'submissions', 'builder_submissions']) assert.equal(sqlite.prepare('select count(*) n from ' + table).get().n, 0)
  sqlite.exec('drop trigger fail_pair')
  const result = await send(input)
  const [p, b] = result.receipts
  const [pc, bc] = input.codes
  assert.deepEqual((await send(input)).receipts.map(row => row.id), [p.id, b.id])
  await assert.rejects(send({ ...input, codes: [token(), token()] }), { code: 'STALE_REVISION' })
  for (const code of [undefined, pc, input.batchId, token()]) await assert.rejects(view(b.id, code), { code: 'NOT_FOUND' })
  await assert.rejects(view(p.id, bc, { action: 'withdraw', revision: 0 }), { code: 'NOT_FOUND' })
  const stored = JSON.stringify(sqlite.prepare('select * from web_receipts').all())
  assert.ok(!stored.includes(bc) && !stored.includes(pc))
  assert.ok(!JSON.stringify(await reviewContext(db)).includes('codeHash'))
  await approve(p.id)
  await reviewFollowUp(db, admin, { id: b.id, action: 'request', feedback: 'Please add bio', revision: 0 })
  assert.equal((await view(b.id, bc)).status, 'needs information')
  await assert.rejects(reviewBuilderSubmission(db, b.id, admin, { action: 'approve', revision: 1 }))
  const edit = { action: 'supplement', revision: 1, reply: 'Done', bio: 'New bio' }
  for (const fields of [{ publishedAt: 1 }, { status: 'approved' }, { tagline: 'wrong type' }, { verifiedAt: 1 }]) {
    await assert.rejects(view(b.id, bc, { ...edit, ...fields }), { code: 'INVALID_BODY' })
  }
  assert.equal((await view(b.id, bc, edit)).status, 'pending')
  await assert.rejects(view(b.id, bc, edit), { code: 'STALE_REVISION' })
  const builder = await reviewBuilderSubmission(db, b.id, admin, { action: 'approve', revision: 2 })
  assert.equal(builder.profile.bio, 'New bio')
  assert.equal((await view(b.id, bc)).publicPath, null)
  assert.equal((await view(p.id, pc)).publicPath, '/product/one')
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 1)
})

test('builder-first approval never publishes an empty profile, independent withdrawal closes stale approval', async (t) => {
  const { send, view, db, approve, feed } = fixture(t)
  const data = joint()
  const [p, b] = (await send(data)).receipts
  await reviewBuilderSubmission(db, b.id, admin, { action: 'approve' })
  assert.equal(await getPublishedBuilderBySlug(db, profile.slug), null)
  await view(p.id, data.codes[0], { action: 'withdraw', revision: 0 })
  await assert.rejects(approve(p.id))
  assert.deepEqual(await feed(), [])
  assert.equal((await view(p.id, data.codes[0])).status, 'withdrawn')
  assert.equal((await view(b.id, data.codes[1])).status, 'approved')
})

test('concurrent withdrawal and approval admit a single winner', async (t) => {
  const { send, view, approve, feed } = fixture(t)
  const request = guest({ project })
  const [p] = (await send(request)).receipts
  const outcomes = await Promise.allSettled([view(p.id, request.codes[0], { action: 'withdraw', revision: 0 }), approve(p.id)])
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1)
  const state = await view(p.id, request.codes[0])
  assert.equal((await feed()).length, state.status === 'approved' ? 1 : 0)
  await assert.rejects(approve(p.id))
})

test('existing work accepts independent builder review, suggestions never mutate public records', async (t) => {
  const { send, db, approve, view, feed } = fixture(t)
  const p = (await send(guest({ project }))).receipts[0]
  const { projectId } = await approve(p.id)
  const b = (await send(guest({ projectId, author }))).receipts[0]
  await reviewBuilderSubmission(db, b.id, admin, { action: 'approve' })
  const before = await feed()
  assert.equal(before[0].id, projectId)
  assert.equal(before[0].slug, 'one')
  assert.equal(before[0].builder, null)
  await assert.rejects(send(guest({ projectId, author })), { code: 'BUILDER_CONFLICT' })
  const other = { ...author, profile: { ...profile, slug: 'other', websiteUrl: 'https://other.example' } }
  assert.ok((await send(guest({ projectId, author: other }))).receipts[0])
  for (const action of ['update', 'removal']) {
    const data = guest({ change: { action, targetType: 'project', targetId: projectId, reason: 'Incorrect', sourceUrl: project.projectUrl } })
    const [{ id }] = (await send(data)).receipts
    assert.ok((await reviewContext(db)).web.some(r => r.id === id && r.reason === 'Incorrect'))
    await reviewFollowUp(db, admin, { id, action: 'decline', feedback: 'Reviewed' })
    assert.equal((await view(id, data.codes[0])).feedback, 'Reviewed')
    assert.deepEqual(await feed(), before)
  }
})

test('strict validation and private rejection', async (t) => {
  const { send, view, db } = fixture(t)
  for (const request of [guest({ project: { ...project, projectUrl: '' } }), guest({ project, owner: 'admin' }),
    guest({ project, author }), { ...joint(), codes: ['a'.repeat(64), 'a'.repeat(64)] }, guest({ projectId: 'absent', author })]) {
    await assert.rejects(send(request))
  }
  const data = guest({ project })
  const [p] = (await send(data)).receipts
  await rejectSubmission(db, { submissionId: p.id, reviewerId: admin, reviewNote: 'confidential', now: new Date() })
  const result = await view(p.id, data.codes[0])
  assert.equal(result.status, 'rejected')
  assert.equal(result.feedback, null)
  assert.ok(!JSON.stringify(result).includes('confidential'))
})

test('Web confirmation fires submit_product only for a new project, never for replays or builder-only intake', async (t) => {
  const { registerHooks } = await import('node:module')
  const { ref, computed, watch } = await import('vue')
  const { ads } = await import('../app/utils/site-ads.ts')
  const track = t.mock.method(ads, 'track', () => {})
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@clerk/nuxt/composables') {
        return { url: 'data:text/javascript,export function useAuth(){throw Error("Unexpected Clerk call")}', shortCircuit: true }
      }
      return next(specifier, context)
    },
  })
  t.after(() => hooks.deregister())
  const { useWebIntake } = await import('../app/composables/useWebIntake.ts')
  const oldFetch = globalThis.$fetch
  const cleanup = []
  Object.assign(globalThis, { ref, computed, watch, onBeforeUnmount: fn => cleanup.push(fn) })
  t.after(() => {
    for (const fn of cleanup) fn()
    for (const name of ['ref', 'computed', 'watch', 'onBeforeUnmount']) delete globalThis[name]
    globalThis.$fetch = oldFetch
  })
  const project = { id: crypto.randomUUID(), submittedAt: new Date().toISOString(), kind: 'project' }
  const builder = { ...project, id: crypto.randomUUID(), kind: 'builder' }
  for (const [receipts, replay] of [[[project, builder], false], [[project, builder], true], [[builder], false]]) {
    const intake = useWebIntake()
    let requests = 0
    globalThis.$fetch = async () => {
      requests++
      return { success: true, data: { guest: true, receipts, replay } }
    }
    await Promise.all([intake.send({}, receipts.length), intake.send({}, receipts.length)])
    assert.equal(requests, 1)
    assert.equal(intake.tickets.value.length, receipts.length)
  }
  assert.equal(track.mock.callCount(), 1)
  assert.deepEqual(track.mock.calls[0].arguments, ['submit_product', { conversion_id: project.id, conversion_time: project.submittedAt }])
})
