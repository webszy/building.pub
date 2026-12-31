import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestDatabase, migrationFiles, applyTestMigrations } from './test-database.ts'
import { agentJobs, submissions, builderSubmissions } from '../server/database/schema/index.ts'
import { submitWeb } from '../server/services/web-submissions.ts'
import { followReceipt, reviewContext } from '../server/services/web-progress.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'
import { accept, deliver, expireIntake, limits } from '../server/services/agent/intake.ts'
import { approveSubmission, rejectSubmission } from '../server/services/submissions.ts'
import { invalidFields, tools } from '../shared/agent-contract.ts'
import { parseProjectDraft } from '../shared/submissions.ts'

const base = 'http://127.0.0.1:34813'
const now = new Date()
const work = { batchId: 'fixture', name: 'Fixture', projectUrl: 'https://app.example', sourceUrl: 'https://app.example',
  confirmed: true, adultTermsAccepted: true, category: 'Design', stage: 'Building', idempotencyKey: 'new-work' }
const author = { name: 'Fixture', slug: 'fixture', type: 'Team', sourceUrl: 'https://team.example', confirmed: true, adultTermsAccepted: true, idempotencyKey: 'new-author' }
const evidence = { evidenceUrl: 'https://team.example/work', evidence: 'Fixture credit' }
const quota = limits({})
const draft = parseProjectDraft({ ...work, websiteUrl: work.projectUrl }).draft

async function setup(t) {
  const { database: db, sqlite, close } = createTestDatabase()
  t.after(close)
  sqlite.exec("insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values('editor','editor','admin',1,1,1)")
  const messages = []
  const queue = { async send(msg) { messages.push(msg) } }
  const submit = (op, body, config = quota, bucket = 'ip') => accept(db, queue, bucket, op, body, config, base)
  const run = async (body = messages.shift(), attempts = 1) => {
    let action = ''
    await deliver(db, { body, attempts, ack: () => { action = 'ack' }, retry: () => { action = 'retry' } })
    return action
  }
  const read = id => getSubmissionResult(db, id)
  return { db, sqlite, messages, submit, run, read }
}

const idOf = url => new URL(url).pathname.split('/').at(-1)
const profile = { name: author.name, type: author.type, slug: author.slug, sourceUrl: author.sourceUrl }
const joint = { ...work, ...evidence, builder: profile }
function webProject({ adultTermsAccepted, ...project }) {
  assert.equal(adultTermsAccepted, true)
  return project
}
const next = n => ({ ...work, projectUrl: 'https://app.example/' + n, idempotencyKey: 'more-work-' + n })

test('0007 preserves reviewed and pending content and existing verified credits', async (t) => {
  const { sqlite, close } = createTestDatabase(migrationFiles.slice(0, 7))
  t.after(close)
  sqlite.exec(`insert into projects(id,name,slug,website_url,normalized_url,stage,category,created_at,updated_at,published_at)
    values('p','Old','old','https://old.example','https://old.example/','Building','Design',1,1,1);
    insert into builders(id,name,slug,created_at,published_at) values('b','Builder','builder',1,1);
    insert into project_builders(project_id,builder_id,verified_at,verified_by) values('p','b',1,'human');
    insert into submissions(id,url,normalized_url,status,submitted_at) values('s','https://pending.example','https://pending.example/','pending',1)`)
  applyTestMigrations(sqlite, migrationFiles.slice(7))
  assert.equal(sqlite.prepare('select revision from submissions where id=?').get('s').revision, 0)
  assert.equal(sqlite.prepare('select verified_by from project_builders where project_id=? and builder_id=?').get('p','b').verified_by, 'human')
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('0011 preserves old jobs, links and credentials without granting anonymous execution', async (t) => {
  const { database: db, sqlite, close } = createTestDatabase(migrationFiles.slice(0, 11))
  t.after(close)
  sqlite.exec(`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values('a','editor','admin',1,1,1);
    insert into agent_tokens(id,owner,name,digest,scopes,created,expires) values('t','a','old','unused','submissions:write',1,2);
    insert into agent_jobs(id,owner,token_id,operation,idem_key,payload,state,created) values
      ('old','a','t','builder','original','{}','succeeded',1),
      ('late','a','t','project','outbox','{}','queued',1),
      ('edit','a','t','supplement','update','{}','unsent',1);
    insert into submissions(id,url,normalized_url,status,submitted_at,builder_receipt_id)
    values('work','https://old.example','https://old.example/','pending',1,'old')`)
  sqlite.exec('begin')
  applyTestMigrations(sqlite, migrationFiles.slice(11))
  sqlite.exec('commit')
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal(sqlite.prepare('select builder_receipt_id from submissions').get().builder_receipt_id, 'old')
  const history = sqlite.prepare('select * from agent_jobs order by id').all()
  for (const { id } of history) {
    for (const v of [1, 2]) {
      let acked = false
      await deliver(db, { body: { id, v }, attempts: 1, ack: () => { acked = true }, retry: assert.fail })
      assert.ok(acked)
    }
    assert.equal(await getSubmissionResult(db, id), 'missing')
  }
  assert.deepEqual(sqlite.prepare('select * from agent_jobs order by id').all(), history)
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 1)
  assert.equal(sqlite.prepare('select count(*) n from agent_tokens').get().n, 1)
})

test('eight tools exclude privilege injection, private references and invalid combinations', () => {
  assert.equal(Object.keys(tools).length, 8)
  assert.deepEqual(invalidFields('submit_project', joint), [])
  for (const patch of [{ confirmed: false }, { reviewedBy: 'a' }, { projectId: 'p' }, { stage: 'published' },
    { sourceUrl: 'javascript:run' }, { builderId: 'b' }, { builderReceiptId: crypto.randomUUID(), ...evidence },
    { builder: { ...profile, owner: 'admin' }, ...evidence }, { builder: profile, builderId: 'b', ...evidence },
    { projectUrl: '' }, { returnUrl: 'https://elsewhere.example' }, { receiptId: 'id' }]) {
    assert.ok(invalidFields('submit_project', { ...work, ...patch }).length)
  }
  assert.ok(invalidFields('submit_builder', { ...author, projectReceiptId: 'ref', ...evidence }).length)
  assert.ok(invalidFields('search_builders', { pageSize: 21, q: 'x' }).length)
})

test('failed dispatch recovers, concurrent replays and deliveries create one independent pair', async (t) => {
  const { submit, messages, db, sqlite, run, read } = await setup(t)
  await assert.rejects(accept(db, undefined, 'ip', 'project', joint, quota, base), /QUEUE_UNAVAILABLE/)
  await assert.rejects(accept(db, { send: async () => { throw Error('offline') } }, 'ip', 'project', joint, quota, base), /SEND_FAILED/)
  const [job] = await db.select().from(agentJobs)
  assert.equal(job.state, 'unsent')
  assert.equal(job.owner, null)
  assert.equal(job.tokenId, null)
  const replay = await Promise.all(Array.from({ length: 10 }, () => submit('project', joint)))
  const result = replay[0]
  assert.ok(replay.every(r => r.url === result.url && r.builderUrl === result.builderUrl))
  assert.equal(idOf(result.url), job.id)
  assert.equal(idOf(result.builderUrl), job.builderResultId)
  assert.deepEqual(messages, [{ id: job.id, v: 2 }])
  assert.equal(await read(job.id), 'waiting')
  assert.equal(await read(job.builderResultId), 'waiting')
  assert.deepEqual(await submit('project', { ...joint, projectUrl: work.projectUrl + '/?utm_source=x' }), result)
  await assert.rejects(submit('project', { ...joint, builder: { ...profile, name: 'Other' } }), /IDEMPOTENCY/)
  await Promise.all([run(messages[0]), run(messages[0])])
  await run(messages[0])
  assert.equal((await db.select().from(submissions)).length, 1)
  const [builder] = await db.select().from(builderSubmissions)
  assert.equal(builder.projectSubmissionId, job.id)
  assert.equal(builder.id, job.builderResultId)
  assert.deepEqual((await reviewContext(db)).agents, [{ id: job.id, batchId: work.batchId }, { id: builder.id, batchId: work.batchId }])
  assert.equal(sqlite.prepare('select count(*) n from web_receipts').get().n, 0)
  assert.equal(sqlite.prepare("select attempt_count n from submission_rate_limits where bucket_key='write:ip'").get().n, 1)
  for (const action of ['read', 'withdraw', 'supplement']) {
    await assert.rejects(followReceipt(db, null, { action, id: job.id, code: job.id, revision: 0 }), /NOT_FOUND/)
  }
  await approveSubmission(db, { submissionId: job.id, reviewerId: 'editor', draft, now })
  assert.deepEqual(await read(job.id), { path: '/product/fixture' })
  assert.equal(await read(builder.id), 'waiting')
  assert.deepEqual(await submit('project', joint), result)
  const existing = await submit('project', { ...work, idempotencyKey: 'existing-app' })
  assert.equal(existing.status, 'already_exists')
  assert.equal(existing.url, base + '/product/fixture')
})

test('simultaneous keys, pending duplicates, rejected URL reuse, no private links', async (t) => {
  const { submit, db, messages, run, read } = await setup(t)
  const pair = await Promise.all([submit('project', work), submit('project', work)])
  assert.deepEqual(pair[0], pair[1])
  assert.equal(messages.length, 1)
  const duplicate = { ...work, idempotencyKey: 'other-key' }
  await assert.rejects(submit('project', duplicate), /DUPLICATE_OR_CONFLICT/)
  await run()
  await assert.rejects(submit('project', duplicate), /DUPLICATE_OR_CONFLICT/)
  const id = idOf(pair[0].url)
  await rejectSubmission(db, { submissionId: id, reviewerId: 'editor', now, reviewNote: 'private' })
  assert.equal(await read(id), 'closed')
  assert.notEqual((await submit('project', duplicate)).url, pair[0].url)
})

test('only public references, exact identity and credit-only review with no project overwrite', async (t) => {
  const { submit, db, sqlite, run, read } = await setup(t)
  sqlite.exec(`insert into projects(id,name,slug,website_url,normalized_url,stage,category,created_at,updated_at,published_at)
    values('a','One','one','https://p.example','https://p.example/','Building','Design',1,1,1),
          ('b','Two','two','https://q.example','https://q.example/','Building','Design',1,1,1);
    insert into builders(type,id,name,slug,created_at,published_at,github_url) values('Team','b','Existing','public',1,1,'https://github.com/test'), ('Team','h','Draft','private',1,NULL,NULL);
    insert into project_builders(project_id,builder_id,verified_at,verified_by) values('a','b',1,'human')`)
  const known = await submit('builder', { ...author, githubUrl: 'https://github.com/TEST/' })
  assert.equal(known.status, 'already_exists')
  assert.equal(known.url, base + '/builder/public')
  await assert.rejects(submit('project', { ...work, ...evidence, builderId: 'h' }), /INVALID_BODY/)
  const link = await submit('project', { projectId: 'b', builderId: 'b', batchId: 'credit', sourceUrl: work.sourceUrl,
    ...evidence, idempotencyKey: 'credit-only', confirmed: true, adultTermsAccepted: true })
  assert.equal(link.status, 'accepted')
  await run()
  const id = idOf(link.url)
  await assert.rejects(approveSubmission(db, { submissionId: id, reviewerId: 'editor', draft, now }), /INVALID_BODY/)
  await approveSubmission(db, { submissionId: id, reviewerId: 'editor', existingProjectId: 'b', now })
  assert.equal(await read(id), 'waiting')
  assert.equal(sqlite.prepare('select count(*) n from projects').get().n, 2)
  const lost = await submit('project', { ...work, ...evidence, builderId: 'b' })
  sqlite.exec("update builders set published_at=null where id='b'")
  await run()
  assert.equal(await read(idOf(lost.url)), 'closed')
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 1)
})

test('invalid payload, stopped job, and bounded retry cannot produce review rows', async (t) => {
  const { submit, sqlite, messages, run, read } = await setup(t)
  for (let n = 0; n < 3; n++) await submit('project', next(n))
  sqlite.prepare("update agent_jobs set payload=json_set(payload,'$.admin',1) where id=?").run(messages[0].id)
  sqlite.prepare("update agent_jobs set state='failed' where id=?").run(messages[1].id)
  sqlite.prepare("update agent_jobs set payload='invalid' where id=?").run(messages[2].id)
  assert.equal(await run(messages[0]), 'ack')
  assert.equal(await run(messages[1]), 'ack')
  assert.equal(await run(messages[2], 4), 'retry')
  assert.equal(await run(messages[2], 5), 'ack')
  for (const { id } of messages) assert.equal(await read(id), 'closed')
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 0)
})

test('batch and queue full or hourly cap roll back the admission and return retry guidance', async (t) => {
  const { submit, db } = await setup(t)
  await submit('project', work)
  for (const [key, code] of [['hourly', 'RATE_LIMITED'], ['batch', 'BATCH_FULL'], ['capacity', 'QUEUE_FULL']]) {
    await assert.rejects(submit('project', next(1), { ...quota, [key]: 1 }),
      error => error.status === 429 && error.message === code && error.retryAfter > 0)
  }
  assert.equal((await db.select().from(agentJobs)).length, 1)
})

test('Web and MCP share IP and global capacity atomically, even across a replay', async (t) => {
  const { submit, db, sqlite } = await setup(t)
  const web = { batchId: crypto.randomUUID(), codes: ['a'.repeat(64)], relationship: 'creator', adultTermsAccepted: true, project: webProject(next(0)) }
  await submitWeb(db, null, web, 'ip')
  for (let i = 1; i < 5; i++) await submit('project', next(i))
  await assert.rejects(submit('builder', author), { status: 429 })
  assert.ok((await submitWeb(db, null, web, 'ip')).replay)
  const other = { ...web, batchId: crypto.randomUUID(), project: webProject(next(6)), codes: ['b'.repeat(64)] }
  await assert.rejects(submitWeb(db, null, other, 'ip'), /RATE_LIMITED/)
  sqlite.exec("update submission_rate_limits set attempt_count=59 where bucket_key='submission:global'")
  const last = await Promise.allSettled([submitWeb(db, null, other, 'other'), submit('project', next(7), quota, 'third')])
  assert.equal(last.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(sqlite.prepare("select attempt_count n from submission_rate_limits where bucket_key='submission:global'").get().n, 60)
  await assert.rejects(submit('builder', author, quota, 'last'), { status: 429 })
})

test('a queued job keeps its reservation and cannot be resent after a slow delivery', async (t) => {
  const { db, submit, sqlite, messages } = await setup(t)
  const receipt = await submit('project', work)
  sqlite.exec('update agent_jobs set sent=1')
  assert.deepEqual(await submit('project', work), receipt)
  assert.equal(messages.length, 1)
  const web = { batchId: crypto.randomUUID(), codes: ['a'.repeat(64)], relationship: 'creator', adultTermsAccepted: true, project: webProject(work) }
  await assert.rejects(submitWeb(db, null, web, 'other'), /ALREADY_PENDING/)
  assert.equal(sqlite.prepare('select count(*) n from web_receipts').get().n, 0)
  sqlite.exec("update agent_jobs set created=1")
  await submit('project', next(1), { ...quota, batch: 1 })
})

test('two concurrent requests for one credit admit only one applicant, including across Web and Queue', async (t) => {
  const { db, sqlite, submit, run } = await setup(t)
  sqlite.exec(`insert into projects(id,name,slug,website_url,normalized_url,stage,category,created_at,updated_at,published_at)
    values('a','One','one','https://p.example','https://p.example/','Building','Design',1,1,1),
          ('b','Two','two','https://q.example','https://q.example/','Building','Design',1,1,1)`)
  const web = (projectId, slug) => submitWeb(db, null, {
    batchId: crypto.randomUUID(), codes: [crypto.randomUUID().replaceAll('-', '').repeat(2)], relationship: 'creator', adultTermsAccepted: true, projectId,
    author: { ...evidence, sourceUrl: profile.sourceUrl, profile: { ...profile, headline: slug, slug } },
  }, 'other')
  const pair = await Promise.allSettled([web('a', 'one'), web('a', 'two')])
  assert.equal(pair.filter(item => item.status === 'fulfilled').length, 1)
  const mixed = await Promise.allSettled([submit('builder', { ...author, ...evidence, projectId: 'b' }), web('b', 'three')])
  assert.equal(mixed.filter(item => item.status === 'fulfilled').length, 1)
  if (mixed[0].status === 'fulfilled') await run()
  assert.equal(sqlite.prepare('select count(*) n from builder_submissions').get().n, 2)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('an unconfirmed lease never promises success to a parallel replay and can be retried', async (t) => {
  const { db, sqlite, submit, messages, run } = await setup(t)
  const leased = Promise.withResolvers()
  const lost = Promise.withResolvers()
  const pending = accept(db, { send() { leased.resolve(); return lost.promise } }, 'ip', 'project', work, quota, base)
  await leased.promise
  const second = await Promise.allSettled([submit('project', work)])
  lost.reject(new Error('offline'))
  await assert.rejects(pending, /SEND_FAILED_REPLAY_KEY/)
  assert.equal(second[0].status, 'rejected')
  assert.equal(second[0].reason.message, 'SEND_PENDING_REPLAY_KEY')
  assert.equal(second[0].reason.status, 503)
  assert.ok(second[0].reason.retryAfter > 0)
  assert.equal(messages.length, 0)
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 0)
  const retry = await submit('project', work)
  assert.equal(retry.status, 'accepted')
  await run()
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 1)
})

test('lost queue acknowledgements and expired leases allow one insert across redelivery', async (t) => {
  const { db, sqlite, messages, run, submit } = await setup(t)
  const lostAck = { async send(body) { messages.push(body); throw Error('ack lost') } }
  await assert.rejects(accept(db, lostAck, 'ip', 'project', work, quota, base), /SEND_FAILED_REPLAY_KEY/)
  sqlite.exec('update agent_jobs set sent=unixepoch()-61')
  const receipt = await submit('project', work)
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[0], messages[1])
  await Promise.all([run(messages[0]), run(messages[1])])
  assert.deepEqual(await submit('project', work), receipt)
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 1)
})

test('scheduled expiry closes abandoned leases, wipes contacts and releases capacity without a visitor', async (t) => {
  const { db, sqlite, run, submit, read } = await setup(t)
  const offline = { async send() { throw Error('offline') } }
  await assert.rejects(accept(db, offline, 'ip', 'project', joint, quota, base), /SEND_FAILED/)
  const [job] = await db.select().from(agentJobs)
  sqlite.prepare('insert into submission_notifications (id,job_id,email,updated_at) values(?,?,?,1)')
    .run(job.id, job.id, 'synthetic@example.invalid')
  sqlite.exec('update agent_jobs set created=1,sent=unixepoch()')
  await expireIntake(db)
  assert.equal(await read(job.id), 'waiting')
  sqlite.exec('update agent_jobs set sent=1')
  await expireIntake(db)
  await expireIntake(db)
  assert.equal(await read(job.id), 'closed')
  assert.equal(await read(job.builderResultId), 'closed')
  assert.equal(sqlite.prepare("select count(*) n from submission_notifications where state='closed' and email is null").get().n, 1)
  assert.equal(sqlite.prepare("select count(*) n from agent_jobs where state='failed' and payload='{}' and entity is null and credit is null").get().n, 1)
  await run({ id: job.id, v: 2 })
  assert.equal(sqlite.prepare('select count(*) n from submissions').get().n, 0)
  await assert.rejects(submit('project', joint), /INTAKE_CLOSED/)
  assert.equal((await submit('project', { ...joint, idempotencyKey: 'retry-after-expiry' }, { ...quota, capacity: 1 })).status, 'accepted')
})

test('a slug alone cannot certify a different builder and contacts fail closed without delivery', async (t) => {
  const { sqlite, submit } = await setup(t)
  sqlite.exec(`insert into projects(id,name,slug,website_url,normalized_url,stage,category,created_at,updated_at,published_at)
    values('a','One','one','https://p.example','https://p.example/','Building','Design',1,1,1);
    insert into builders(type,id,name,slug,created_at,published_at,github_url) values('Team','b','Existing','fixture',1,1,'https://github.com/fixture');
    insert into project_builders(project_id,builder_id,verified_at,verified_by) values('a','b',1,'human')`)
  await assert.rejects(submit('builder', { ...author, websiteUrl: 'https://other.example' }), /BUILDER_SLUG_CONFLICT_REVIEW_REQUIRED/)
  await assert.rejects(submit('project', { ...work, projectContactEmail: 'contact@app.example', contactSourceUrl: work.sourceUrl }), /NOTIFICATIONS_UNAVAILABLE/)
  assert.equal(sqlite.prepare('select count(*) n from agent_jobs').get().n, 0)
})
