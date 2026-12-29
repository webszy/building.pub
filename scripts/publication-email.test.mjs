import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyTestMigrations, createTestDatabase, migrationFiles } from './test-database.ts'
import { accept, consume, deliver as deliverIntake, limits } from '../server/services/agent/intake.ts'
import { approveSubmission, rejectSubmission } from '../server/services/submissions.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'
import { addSubmissionEmail, canSubscribe, contactCandidate } from '../server/services/submission-email.ts'
import { afterReview, deliverPublicationEmail } from '../server/services/publication-email.ts'

const candidate = { email: 'office@tool.example', contactSourceUrl: 'https://tool.example/contact' }
const corrected = { email: 'team@tool.example', contactSourceUrl: 'https://tool.example/about' }
const active = { email: 'reader@inbox.example', confirmed: true }
const approval = { actor: 'editor', contact: corrected }

test('0012 keeps existing receipts and jobs intact without treating Web contact as consent', (t) => {
  const { sqlite, close } = createTestDatabase(migrationFiles.filter(name => name < '0012'))
  t.after(close)
  sqlite.exec(`insert into web_receipts(id, kind, batch_id, position, fingerprint, code_hash, created_at, relationship, contact)
    values ('legacy', 'project', 'batch', 0, 'before', 'private', 10, 'maker', 'legacy@site.example');
    insert into agent_jobs(id, operation, idem_key, payload, state, created)
    values ('old-job', 'project', 'existing', '{}', 'queued', 11)`)
  const history = () => sqlite.prepare('select * from web_receipts cross join agent_jobs').all()
  const before = history()
  applyTestMigrations(sqlite, ['0012_submission_notifications.sql'])
  assert.deepEqual(history(), before)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal(sqlite.prepare('select count(*) n from submission_notifications').get().n, 0)
})

function setup(t) {
  const { database: db, sqlite, binding, close } = createTestDatabase()
  t.after(close)
  const mail = []
  const queue = []
  const env = {
    DB: binding, APP_URL: 'https://site.example', PUBLICATION_EMAIL_ENABLED: 'true',
    PUBLICATION_EMAIL_FROM: 'notice@site.example',
    PUBLICATION_EMAIL: { async send(message) { mail.push(message); return { messageId: crypto.randomUUID() } } },
    INTAKE_QUEUE: { async send(body) { queue.push(body) } },
  }
  const event = { context: { cloudflare: { env } } }
  const notice = id => sqlite.prepare('select * from submission_notifications where id=?').get(id)
  function finished(id, state, error = null) {
    const row = notice(id)
    assert.equal(row.state, state)
    assert.equal(row.error, error)
    assert.deepEqual([row.email, row.project_contact_email, row.contact_source_url], [null, null, null])
  }
  async function pending(slug, contact) {
    const projectUrl = 'https://' + slug + '.example'
    const data = {
      projectUrl, sourceUrl: projectUrl, name: 'Private draft', category: 'Design', stage: 'Building',
      batchId: 'fixture', confirmed: true, idempotencyKey: crypto.randomUUID(),
      ...(contact && { projectContactEmail: contact.email, contactSourceUrl: contact.contactSourceUrl }),
    }
    const result = await accept(db, { send: async () => {} }, 'local', 'project', data, limits({}), env.APP_URL)
    const id = result.url.split('/').at(-1)
    await consume(db, id)
    const review = { submissionId: id, now: new Date(), reviewerId: 'editor', reviewNote: 'Private review' }
    const draft = { slug, websiteUrl: projectUrl, name: 'Public name', category: data.category, stage: data.stage }
    return { id, approve: existingProjectId => approveSubmission(db, { ...review, draft, existingProjectId }),
      reject: () => rejectSubmission(db, review) }
  }
  async function deliver(body) {
    let acknowledgements = 0
    await deliverPublicationEmail(db, env, { body, attempts: 1, ack: () => acknowledgements++, retry: assert.fail })
    assert.equal(acknowledgements, 1)
  }
  const subscribe = (id, input = active, bucket = 'local') => addSubmissionEmail(db, id, input, bucket, 'active')
  return { db, sqlite, env, event, mail, queue, notice, finished, pending, deliver, subscribe }
}

test('publication succeeds without email, an unverified candidate cannot trigger delivery', async (t) => {
  const { db, event, pending, queue, notice, finished, subscribe } = setup(t)
  const empty = await pending('empty')
  await empty.approve()
  await afterReview(event, { id: empty.id, approval })
  assert.equal(notice(empty.id), undefined)
  assert.deepEqual(await getSubmissionResult(db, empty.id), { path: '/product/empty' })
  const unconfirmed = await pending('unconfirmed', candidate)
  await unconfirmed.approve()
  await afterReview(event, { id: unconfirmed.id })
  finished(unconfirmed.id, 'closed')
  const denied = await pending('rejected', candidate)
  await subscribe(denied.id)
  await denied.reject()
  await afterReview(event, { id: denied.id })
  finished(denied.id, 'closed')
  for (const { id } of [empty, unconfirmed, denied]) {
    assert.equal(await canSubscribe(db, id), false)
    await assert.rejects(subscribe(id), /NOT_FOUND/)
  }
  assert.deepEqual(queue, [])
})

test('official address requires review, accepts an editor correction and never leaks into payloads', async (t) => {
  const { db, sqlite, event, pending, queue, notice, mail, finished, deliver } = setup(t)
  const { id, approve } = await pending('official', candidate)
  assert.deepEqual(await contactCandidate(db, id), candidate)
  await addSubmissionEmail(db, id, corrected, 'other', 'official')
  assert.deepEqual(await contactCandidate(db, id), candidate)
  assert.doesNotMatch(sqlite.prepare('select payload from agent_jobs where id=?').get(id).payload, /@|\/contact/)
  await approve()
  await afterReview(event, { id, approval })
  assert.deepEqual(queue, [{ v: 3, id }])
  assert.equal(notice(id).confirmed_by, approval.actor)
  assert.equal(await contactCandidate(db, id), null)
  await deliver(queue[0])
  finished(id, 'sent')
  assert.equal(mail[0].to, corrected.email)
  assert.match(mail[0].text, /Public name.*published/)
  assert.match(mail[0].text, /public business contact/)
  assert.doesNotMatch(mail[0].text, /requested|Private|@|\/contact|\/about|submission-result/)
  assert.doesNotMatch(mail[0].subject, /[\r\n@]/)
})

test('one private opt-in takes precedence across concurrent reviews, duplicate deliveries and aliases', async (t) => {
  const { db, sqlite, event, pending, subscribe, queue, mail, finished, deliver } = setup(t)
  const { id, approve } = await pending('chosen', candidate)
  const response = await subscribe(id)
  const other = { ...active, email: 'someone@other.example' }
  for (const result of await Promise.all([subscribe(id), subscribe(id, other)])) assert.deepEqual(result, response)
  assert.doesNotMatch(JSON.stringify(response), /@|\/contact/)
  const { projectId } = await approve()
  await Promise.all([afterReview(event, { id, approval }), afterReview(event, { id, approval })])
  assert.deepEqual(queue, [{ v: 3, id }])
  await Promise.all([deliver(queue[0]), deliver(queue[0])])
  finished(id, 'sent')
  sqlite.exec('update projects set published_at=null')
  assert.equal(await getSubmissionResult(db, id), 'closed')
  sqlite.exec('update projects set published_at=unixepoch()')
  await afterReview(event, { id, approval })
  await deliver(queue[0])
  const alias = await pending('alias')
  await subscribe(alias.id)
  await alias.approve(projectId)
  await afterReview(event, { id: alias.id })
  finished(alias.id, 'closed')
  assert.equal(queue.length, 1)
  assert.equal(mail.length, 1)
  assert.equal(mail[0].to, active.email)
  assert.match(mail[0].text, /You requested/)
  assert.deepEqual(mail[0].text.match(/https?:\/\/\S+/g), ['https://site.example/product/chosen'])
})

test('malformed, guessed and excessive requests cannot create or replace subscriptions', async (t) => {
  const { db, pending, subscribe, notice, sqlite } = setup(t)
  const { id } = await pending('guarded')
  for (const email of ['bad', 'a@a.example,b@b.example', active.email + '\r\nBcc: hidden@a.example', 'a'.repeat(65) + '@a.example']) {
    await assert.rejects(subscribe(id, { email, confirmed: true }), /INVALID_BODY/)
  }
  for (const contactSourceUrl of ['https://127.0.0.1/', 'http://[::1]', 'https://user:pass@tool.example']) {
    await assert.rejects(addSubmissionEmail(db, id, { ...candidate, contactSourceUrl }, 'local', 'official'), /INVALID_BODY/)
  }
  await assert.rejects(subscribe(id, { ...active, confirmed: false }), /INVALID_BODY/)
  await assert.rejects(subscribe(crypto.randomUUID(), active, 'other'), /NOT_FOUND/)
  assert.equal(notice(id), undefined)
  for (let i = 0; i < 5; i++) await subscribe(id)
  await assert.rejects(addSubmissionEmail(db, id, candidate, 'local', 'official'), /RATE_LIMITED/)
  sqlite.exec("update submission_rate_limits set attempt_count=120 where bucket_key='notice:global'")
  await assert.rejects(subscribe(id, active, 'third'), /RATE_LIMITED/)
  assert.equal(notice(id).email, active.email)
  assert.equal(notice(id).project_contact_email, null)
})

test('a terminal intake failure clears both addresses reserved before joint consumption', async (t) => {
  const { db, sqlite, env, queue, subscribe, finished } = setup(t)
  const { builderUrl } = await accept(db, env.INTAKE_QUEUE, 'local', 'project', {
    projectUrl: 'https://tool.example', sourceUrl: 'https://tool.example', name: 'Tool', category: 'Design', stage: 'Building',
    batchId: 'fixture', confirmed: true, idempotencyKey: crypto.randomUUID(),
    projectContactEmail: candidate.email, contactSourceUrl: candidate.contactSourceUrl,
    builder: { name: 'Maker', slug: 'maker', type: 'Team', sourceUrl: 'https://team.example' },
    evidence: 'Team page', evidenceUrl: 'https://tool.example/team',
  }, limits({}), env.APP_URL)
  const [body] = queue
  const builderId = builderUrl.split('/').at(-1)
  await subscribe(body.id)
  await subscribe(builderId)
  sqlite.exec("update agent_jobs set payload=json_set(payload,'$.admin',1)")
  await deliverIntake(db, { body, attempts: 1, ack() {}, retry: assert.fail })
  for (const id of [body.id, builderId]) {
    finished(id, 'closed')
    assert.equal(await canSubscribe(db, id), false)
  }
  assert.equal(queue.length, 1)
})

test('the daily recipient and hourly site caps prevent provider calls', async (t) => {
  const { sqlite, pending, event, subscribe, queue, mail, finished, deliver } = setup(t)
  for (let n = 0; n < 5; n++) {
    const { id, approve } = await pending('cap-' + n)
    if (n === 4) sqlite.exec("update submission_rate_limits set attempt_count=60 where bucket_key='mail:global'")
    await subscribe(id, n === 4 ? { email: corrected.email, confirmed: true } : active)
    await approve()
    await afterReview(event, { id })
    await deliver(queue.shift())
    if (n < 3) finished(id, 'sent')
    else finished(id, 'failed', 'SEND_LIMIT')
  }
  assert.equal(mail.length, 3)
  assert.equal(sqlite.prepare("select count(*) n from submission_rate_limits where bucket_key like '%@%'").get().n, 0)
})

test('post-review retries are bounded, clear terminal failures and never block public results', async (t) => {
  const { db, env, event, pending, finished, deliver, mail, queue } = setup(t)
  const prepare = env.DB.prepare
  for (const mode of ['transient', 'persistent', 'queue-down']) {
    const { id, approve } = await pending(mode, candidate)
    await approve()
    let failures = 0
    env.DB.prepare = (sql) => {
      if (sql.startsWith('select') && sql.includes('submission_notifications')
        && (mode === 'persistent' || (mode === 'transient' && !failures))) {
        failures++
        throw new Error('Temporary read failure')
      }
      return prepare(sql)
    }
    if (mode === 'queue-down') env.INTAKE_QUEUE.send = async () => { throw new Error('Unavailable') }
    await afterReview(event, { id, approval })
    env.DB.prepare = prepare
    assert.deepEqual(await getSubmissionResult(db, id), { path: '/product/' + mode })
    if (mode === 'transient') {
      assert.equal(failures, 1)
      await deliver(queue.shift())
      finished(id, 'sent')
    } else if (mode === 'persistent') {
      assert.equal(failures, 2)
      finished(id, 'failed', 'SCHEDULING_FAILED')
    } else finished(id, 'failed', 'QUEUE_UNAVAILABLE')
    assert.equal(queue.length, 0)
  }
  assert.equal(mail.length, 1)
})

test('disabled delivery, lost visibility and uncertain provider failures are terminal and private', async (t) => {
  const { db, sqlite, env, event, pending, subscribe, queue, finished, deliver } = setup(t)
  const log = t.mock.method(console, 'error', () => {})
  const provider = t.mock.method(env.PUBLICATION_EMAIL, 'send', async ({ to }) => { throw Error('Ambiguous ' + to) })
  for (const mode of ['disabled', 'failed', 'closed']) {
    const { id, approve } = await pending(mode)
    await subscribe(id)
    await approve()
    env.PUBLICATION_EMAIL_ENABLED = String(mode !== 'disabled')
    await afterReview(event, { id })
    if (mode === 'disabled') assert.equal(queue.length, 0)
    else {
      if (mode === 'closed') sqlite.prepare('update projects set published_at=null where slug=?').run(mode)
      const body = queue.shift()
      await deliver(body)
      await deliver(body)
    }
    finished(id, mode, mode === 'failed' ? 'DELIVERY_UNCERTAIN' : null)
    if (mode !== 'closed') assert.deepEqual(await getSubmissionResult(db, id), { path: '/product/' + mode })
  }
  assert.equal(provider.mock.callCount(), 1)
  env.DB.prepare = () => { throw Error('Database ' + active.email) }
  await afterReview(event, { id: crypto.randomUUID() })
  assert.ok(log.mock.callCount() > 0)
  for (const call of log.mock.calls) assert.doesNotMatch(call.arguments.map(String).join(' '), /@|Database|Ambiguous/)
})
