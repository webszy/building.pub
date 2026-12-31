import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyTestMigrations, createTestDatabase, migrationFiles } from './test-database.ts'
import { accept, consume, deliver as deliverIntake, limits } from '../server/services/agent/intake.ts'
import { approveSubmission, rejectSubmission } from '../server/services/submissions.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'
import { addSubmissionEmail, canSubscribe, contactCandidate } from '../server/services/submission-email.ts'
import { afterReview, decideNotification, deliverPublicationEmail, maintainNotifications } from '../server/services/publication-email.ts'
import { publicationEmail } from '../server/services/publication-email-template.ts'

const candidate = { email: 'office@tool.example', contactSourceUrl: 'https://tool.example/contact' }
const corrected = { email: 'team@tool.example', contactSourceUrl: 'https://tool.example/about' }
const active = { email: 'reader@inbox.example', confirmed: true }
const approval = { actor: 'editor', contact: corrected }

function htmlLinks(html) {
  return [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1])
}

function checkLogo(html) {
  const images = html.match(/<img\b[^>]*>/gi)
  assert.equal(images?.length, 1)
  assert.ok(images[0].includes('src="https://site.example/Building-Brand-Kit/email/logo-bloom@3x.png"'))
  assert.match(images[0], /alt="building.pub" width="135" height="32"/)
}

test('builder notifications escape public names and link only to the profile', () => {
  const url = 'https://site.example/builder/studio'
  const { subject, html } = publicationEmail({
    kind: 'builder profile', name: 'A & B "Studio" <Team>', url, official: false,
  })
  assert.equal(subject, 'Your builder profile is now live on building.pub')
  checkLogo(html)
  assert.match(html, /A &amp; B &quot;Studio&quot; &lt;Team&gt; <em[^>]*>is live/)
  assert.match(html, /View builder profile/)
  assert.doesNotMatch(html, /<Team>|24 hours|View project|consent/)
  assert.deepEqual(htmlLinks(html), [url])
})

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
  sqlite.exec("insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values('editor','editor','admin',1,1,1)")
  const mail = []
  const requests = []
  const queue = []
  const env = {
    DB: binding, APP_URL: 'https://site.example', PUBLICATION_EMAIL_ENABLED: 'true',
    PUBLICATION_EMAIL_FROM: 'notice@site.example',
    PUBLICATION_EMAIL: { async send(message) { if (message.subject.startsWith('Confirm ')) requests.push(message)
      else mail.push(message)
      return { messageId: crypto.randomUUID() } } },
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
      batchId: 'fixture', confirmed: true, adultTermsAccepted: true, idempotencyKey: crypto.randomUUID(),
      ...(contact && { projectContactEmail: contact.email, contactSourceUrl: contact.contactSourceUrl }),
    }
    const result = await accept(db, { send: async () => {} }, 'local', 'project', data, limits({}), env.APP_URL, env)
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
  const subscribe = (id, input = active, bucket = 'local') => addSubmissionEmail(db, id, input, bucket, 'active', env)
  const decide = input => decideNotification(db, env, input)
  const invite = async (id, email = active.email) => {
    const msg = queue.findIndex(body => body.id === id && body.confirmation)
    assert.ok(msg >= 0, 'confirmation queued')
    const body = queue.splice(msg, 1)[0]
    assert.doesNotMatch(JSON.stringify(body), /@|token|hash/i)
    await deliver(body)
    const request = requests.find(row => row.to === email && row.html.includes('#' + body.confirmation + '.'))
    assert.ok(request, 'neutral confirmation sent')
    assert.equal(request.subject, 'Confirm a one-time publication alert')
    checkLogo(request.html)
    assert.ok(!Object.hasOwn(request, 'text'))
    const links = htmlLinks(request.html)
    assert.equal(links.length, 3)
    const [accept, status, cancel] = links.map(link => new URL(link))
    assert.equal(status.href, env.APP_URL + '/submission-result/' + id)
    assert.equal(accept.search, '')
    assert.equal(cancel.search, '?action=decline')
    assert.match(request.html, /Review and confirm/)
    assert.match(request.html, /24 hours/)
    assert.match(request.html, /Decline or withdraw consent/)
    assert.doesNotMatch(request.html, /Private|admin|proof|receipt|<script|data-preview|aria-disabled|DeepUsername/)
    assert.ok(!request.html.includes(email))
    const input = (url, action) => {
      assert.equal(url.origin, env.APP_URL)
      assert.equal(url.pathname, '/api/submission-result/consent')
      const [key, token] = url.hash.slice(1).split('.')
      assert.ok(key === body.confirmation && /^[a-f0-9]{64}$/.test(token))
      return { id: key, action, token }
    }
    return { confirm: input(accept, 'confirm'), decline: input(cancel, 'decline'), body }
  }
  const confirm = async (id, email) => decide((await invite(id, email)).confirm)
  return { db, sqlite, env, event, mail, queue, notice, finished, pending, deliver, subscribe, decide, invite, confirm, requests }
}

test('publication succeeds without email, an unverified candidate cannot trigger delivery', async (t) => {
  const { db, event, pending, queue, notice, finished, subscribe, deliver, requests } = setup(t)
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
  await deliver(queue.shift())
  assert.equal(requests.length, 0)
  for (const { id } of [empty, unconfirmed, denied]) {
    assert.equal(await canSubscribe(db, id), false)
    await assert.rejects(subscribe(id), /NOT_FOUND/)
  }
  assert.deepEqual(queue, [])
})

test('official address requires review, accepts an editor correction and never leaks into payloads', async (t) => {
  const { db, sqlite, event, pending, queue, notice, mail, finished, deliver, env, confirm, requests } = setup(t)
  const { id, approve } = await pending('official', candidate)
  assert.deepEqual(await contactCandidate(db, id), candidate)
  await addSubmissionEmail(db, id, corrected, 'other', 'official', env)
  assert.deepEqual(await contactCandidate(db, id), candidate)
  assert.doesNotMatch(sqlite.prepare('select payload from agent_jobs where id=?').get(id).payload, /@|\/contact/)
  assert.equal(queue.length, 0)
  await approve()
  await afterReview(event, { id, approval })
  assert.equal(mail.length, 0)
  await confirm(id, corrected.email)
  assert.equal(requests.length, 1)
  assert.equal(mail.length, 0)
  assert.deepEqual(queue, [{ v: 3, id }])
  assert.equal(notice(id).confirmed_by, approval.actor)
  assert.equal(await contactCandidate(db, id), null)
  await deliver(queue[0])
  finished(id, 'sent')
  assert.equal(mail[0].to, corrected.email)
  checkLogo(mail[0].html)
  assert.equal(mail[0].subject, 'Your project is now live on building.pub')
  assert.ok(!Object.hasOwn(mail[0], 'text'))
  assert.match(mail[0].html, /Public name <em[^>]*>is live/)
  assert.match(mail[0].html, /public business contact/)
  assert.doesNotMatch(mail[0].html, /requested|Private|\/contact|\/about|submission-result/)
  assert.deepEqual(htmlLinks(mail[0].html), ['https://site.example/product/official'])
  assert.ok(!mail[0].html.includes(corrected.email))
})

test('one private opt-in takes precedence across concurrent reviews, duplicate deliveries and aliases', async (t) => {
  const { db, sqlite, event, pending, subscribe, queue, mail, finished, deliver, confirm } = setup(t)
  const { id, approve } = await pending('chosen', candidate)
  const response = await subscribe(id)
  const other = { ...active, email: 'someone@other.example' }
  for (const result of await Promise.all([subscribe(id), subscribe(id, other)])) assert.deepEqual(result, response)
  assert.doesNotMatch(JSON.stringify(response), /@|\/contact/)
  await confirm(id)
  await deliver(queue.shift()) // The losing invitation has already been discarded.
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
  await confirm(alias.id)
  await alias.approve(projectId)
  await afterReview(event, { id: alias.id })
  finished(alias.id, 'closed')
  assert.equal(queue.length, 1)
  assert.equal(mail.length, 1)
  assert.equal(mail[0].to, active.email)
  assert.equal(mail[0].subject, 'Your project is now live on building.pub')
  assert.ok(!Object.hasOwn(mail[0], 'text'))
  assert.match(mail[0].html, /Public name <em[^>]*>is live/)
  assert.match(mail[0].html, /View project/)
  assert.match(mail[0].html, /You requested/)
  assert.deepEqual(htmlLinks(mail[0].html), ['https://site.example/product/chosen'])
})

test('malformed, guessed and excessive requests cannot create or replace subscriptions', async (t) => {
  const { db, pending, subscribe, notice, sqlite, env } = setup(t)
  const { id } = await pending('guarded')
  for (const email of ['bad', 'a@a.example,b@b.example', active.email + '\r\nBcc: hidden@a.example', 'a'.repeat(65) + '@a.example']) {
    await assert.rejects(subscribe(id, { email, confirmed: true }), /INVALID_BODY/)
  }
  for (const contactSourceUrl of ['https://127.0.0.1/', 'http://[::1]', 'https://user:pass@tool.example']) {
    await assert.rejects(addSubmissionEmail(db, id, { ...candidate, contactSourceUrl }, 'local', 'official', env), /INVALID_BODY/)
  }
  await assert.rejects(subscribe(id, { ...active, confirmed: false }), /INVALID_BODY/)
  await assert.rejects(subscribe(crypto.randomUUID(), active, 'other'), /NOT_FOUND/)
  assert.equal(notice(id), undefined)
  for (let i = 0; i < 5; i++) await subscribe(id)
  await assert.rejects(addSubmissionEmail(db, id, candidate, 'local', 'official', env), /RATE_LIMITED/)
  sqlite.exec("update submission_rate_limits set attempt_count=120 where bucket_key='notice:global'")
  await assert.rejects(subscribe(id, active, 'third'), /RATE_LIMITED/)
  assert.equal(notice(id).email, null)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations where notice_id=? and email=?').get(id, active.email).n, 1)
  assert.equal(notice(id).project_contact_email, null)
})

test('a terminal intake failure clears both addresses reserved before joint consumption', async (t) => {
  const { db, sqlite, env, queue, subscribe, finished } = setup(t)
  const { builderUrl } = await accept(db, env.INTAKE_QUEUE, 'local', 'project', {
    projectUrl: 'https://tool.example', sourceUrl: 'https://tool.example', name: 'Tool', category: 'Design', stage: 'Building',
    batchId: 'fixture', confirmed: true, adultTermsAccepted: true, idempotencyKey: crypto.randomUUID(),
    projectContactEmail: candidate.email, contactSourceUrl: candidate.contactSourceUrl,
    builder: { name: 'Maker', slug: 'maker', type: 'Team', sourceUrl: 'https://team.example' },
    evidence: 'Team page', evidenceUrl: 'https://tool.example/team',
  }, limits({}), env.APP_URL, env)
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
  assert.equal(queue.filter(item => item.v === 2).length, 1)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
})

test('the daily recipient and hourly site caps prevent provider calls', async (t) => {
  const { sqlite, pending, event, subscribe, queue, mail, finished, deliver, confirm } = setup(t)
  for (let n = 0; n < 5; n++) {
    const { id, approve } = await pending('cap-' + n)
    if (n === 4) sqlite.exec("update submission_rate_limits set attempt_count=60 where bucket_key='mail:global'")
    await subscribe(id, n === 4 ? { email: corrected.email, confirmed: true } : active)
    // Exercise the publication cap separately from the invitation cap.
    if (n === 3) sqlite.exec("update submission_rate_limits set window_started_at=1 where bucket_key like 'mail:confirmation:%'")
    await confirm(id, n === 4 ? corrected.email : active.email)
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
  const { db, env, event, pending, finished, deliver, mail, queue, subscribe, confirm } = setup(t)
  const prepare = env.DB.prepare
  for (const mode of ['transient', 'persistent', 'queue-down']) {
    const { id, approve } = await pending(mode, candidate)
    await subscribe(id)
    await confirm(id)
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
  const { db, sqlite, env, event, pending, subscribe, queue, finished, deliver, confirm } = setup(t)
  const log = t.mock.method(console, 'error', () => {})
  const send = env.PUBLICATION_EMAIL.send
  const provider = t.mock.fn(async ({ to }) => { throw Error('Ambiguous ' + to) })
  env.PUBLICATION_EMAIL.send = message => message.subject.startsWith('Confirm ') ? send(message) : provider(message)
  for (const mode of ['disabled', 'failed', 'closed']) {
    env.PUBLICATION_EMAIL_ENABLED = 'true'
    const { id, approve } = await pending(mode)
    await subscribe(id)
    await confirm(id)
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

test('unconfirmed opt-ins cannot authorize a published notice and a rival cannot lock out the recipient', async (t) => {
  const { pending, subscribe, invite, requests, notice, sqlite, deliver, decide, event, queue, mail, finished } = setup(t)
  const { id, approve } = await pending('competition')
  const other = { ...active, email: corrected.email }
  const receipt = await subscribe(id, other)
  assert.deepEqual(await subscribe(id), receipt)
  assert.deepEqual(await subscribe(id, { ...active, email: candidate.email }), receipt)
  assert.equal(queue.length, 2)
  const first = await invite(id, other.email)
  const mine = await invite(id)
  await deliver(first.body)
  assert.equal(requests.length, 2)
  const stored = JSON.stringify(sqlite.prepare('select * from notice_confirmations').all())
  for (const { token } of [mine.confirm, mine.decline, first.confirm, first.decline]) assert.ok(!stored.includes(token))
  await approve()
  await afterReview(event, { id })
  await deliver({ v: 3, id })
  assert.equal(mail.length, 0)
  assert.equal(notice(id).email, null)
  assert.equal(notice(id).state, 'waiting')
  await assert.rejects(decide({ ...mine.confirm, id: first.confirm.id }), /NOT_FOUND/)
  await assert.rejects(decide({ ...mine.decline, action: 'confirm' }), /NOT_FOUND/)
  await assert.rejects(decide({ ...mine.confirm, token: '0'.repeat(64) }), /NOT_FOUND/)
  await assert.rejects(decide({ ...mine.confirm, email: other.email }), /INVALID_BODY/)
  const attempts = await Promise.allSettled([decide(mine.confirm), decide(mine.confirm)])
  assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1)
  assert.equal(queue.length, 1)
  await assert.rejects(decide(mine.confirm), /NOT_FOUND/)
  await assert.rejects(decide(first.confirm), /NOT_FOUND/)
  await assert.rejects(decide(first.decline), /NOT_FOUND/)
  await Promise.all([deliver(queue[0]), deliver(queue[0])])
  finished(id, 'sent')
  assert.equal(mail.length, 1)
  assert.ok(mail[0].to === active.email)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
})

test('recipient decline and a later withdrawal both win over stale delivery or a restored listing', async (t) => {
  const { pending, subscribe, invite, notice, sqlite, deliver, decide, event, queue, mail, finished } = setup(t)
  const invitation = await pending('declined')
  const response = await subscribe(invitation.id)
  const first = await invite(invitation.id)
  await decide(first.decline)
  assert.deepEqual(await subscribe(invitation.id), response)
  assert.equal(queue.length, 0)
  await assert.rejects(decide(first.confirm), /NOT_FOUND/)
  await assert.rejects(decide(first.decline), /NOT_FOUND/)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations where email is not null').get().n, 0)
  await invitation.approve()
  await afterReview(event, { id: invitation.id })
  finished(invitation.id, 'closed')

  const { id, approve } = await pending('withdrawn')
  assert.deepEqual(await subscribe(id), response)
  assert.equal(queue.length, 0, 'a refusal suppresses the same address across jobs')
  await subscribe(id, { ...active, email: candidate.email })
  const mine = await invite(id, candidate.email)
  await decide(mine.confirm)
  await subscribe(id, { ...active, email: corrected.email }, 'other')
  assert.equal(queue.length, 0)
  assert.ok(notice(id).email === candidate.email)
  await approve()
  await afterReview(event, { id })
  assert.equal(notice(id).state, 'queued')
  await decide(mine.decline)
  finished(id, 'closed')
  await assert.rejects(decide(mine.decline), /NOT_FOUND/)
  sqlite.exec("update projects set published_at=null; update projects set published_at=unixepoch()")
  await afterReview(event, { id })
  await deliver(mine.body)
  await deliver(queue[0])
  assert.equal(mail.length, 0)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
})

test('address, result and global limits apply to invitation handoffs without disclosing mailboxes', async (t) => {
  const { pending, subscribe, queue, deliver, requests, sqlite, notice } = setup(t)
  for (let i = 0; i < 5; i++) {
    const { id } = await pending('invitation-' + i)
    if (i === 4) sqlite.exec("update submission_rate_limits set attempt_count=60 where bucket_key='mail:confirmations'")
    await subscribe(id, i === 4 ? { ...active, email: corrected.email } : active)
    const message = queue.shift()
    await Promise.all([deliver(message), deliver(message)])
    if (i >= 3) assert.equal(notice(id).error, 'CONFIRMATION_LIMIT')
  }
  assert.equal(requests.length, 3)
  assert.equal(sqlite.prepare("select count(*) n from submission_rate_limits where bucket_key like '%@%'").get().n, 0)
  assert.equal(sqlite.prepare("select count(*) n from submission_rate_limits where bucket_key like 'mail:result:%'").get().n, 4)
})

test('expired credentials, old waiting contact data and ambiguous handoffs are eventually cleared', async (t) => {
  const { pending, subscribe, notice, sqlite, db, env, invite, decide, finished } = setup(t)
  const { id } = await pending('expires', candidate)
  await subscribe(id)
  const mine = await invite(id)
  sqlite.exec('update notice_confirmations set expires=unixepoch()-1')
  await assert.rejects(decide(mine.confirm), /NOT_FOUND/)
  await assert.rejects(decide(mine.decline), /NOT_FOUND/)
  await maintainNotifications(db, env)
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
  await subscribe(id)
  const replacement = await invite(id)
  assert.notEqual(mine.confirm.id, replacement.confirm.id)
  await decide(replacement.confirm)
  assert.ok(notice(id).email === active.email)
  sqlite.exec('update submission_notifications set updated_at=1')
  await maintainNotifications(db, env)
  finished(id, 'closed')
  assert.equal(sqlite.prepare('select count(*) n from notice_confirmations').get().n, 0)
  const stalled = await pending('stalled')
  await subscribe(stalled.id)
  sqlite.exec("update submission_notifications set state='sending',updated_at=1 where state='waiting'")
  await maintainNotifications(db, env)
  finished(stalled.id, 'failed', 'DELIVERY_UNCERTAIN')
})

test('legacy opt-ins and old queued messages never count as mailbox verification', async (t) => {
  const { sqlite, database: db, close } = createTestDatabase(migrationFiles.filter(name => name < '0015'))
  t.after(close)
  sqlite.exec(`insert into agent_jobs(id, operation, idem_key, payload, state, created)
    values ('legacy', 'project', 'old', '{}', 'succeeded', 11);
    insert into submission_notifications(id,job_id,email,state,updated_at)
    values ('a','legacy','before@site.example','waiting',1),
      ('b','legacy','before@site.example','queued',1), ('c','legacy','before@site.example','sending',1)`)
  applyTestMigrations(sqlite, migrationFiles.filter(name => name.startsWith('0015_')))
  const states = sqlite.prepare('select state,verified_id from submission_notifications order by id').all()
  assert.deepEqual(states.map(x => x.state), ['waiting', 'closed', 'failed'])
  assert.ok(states.every(x => !x.verified_id))
  await maintainNotifications(db, {})
  assert.equal(sqlite.prepare('select count(*) n from submission_notifications where email is not null').get().n, 0)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('bad sender, origin, missing provider and missing queue reject both contact channels before storage', async (t) => {
  const { db, pending, subscribe, env, notice } = setup(t)
  const { id } = await pending('config')
  for (const [key, invalid] of [
    ['PUBLICATION_EMAIL_FROM', 'bad'], ['PUBLICATION_EMAIL_ENABLED', 'false'],
    ['APP_URL', 'http://site.example'], ['APP_URL', 'https://site.example/redirect'],
    ['PUBLICATION_EMAIL', undefined], ['INTAKE_QUEUE', undefined],
  ]) {
    const good = env[key]
    env[key] = invalid
    await assert.rejects(subscribe(id), /SERVICE_UNAVAILABLE/)
    await assert.rejects(addSubmissionEmail(db, id, candidate, 'other', 'official', env), /SERVICE_UNAVAILABLE/)
    assert.equal(notice(id), undefined)
    env[key] = good
  }
})

test('a lost confirmation send acknowledgement does not grant consent or automatically resend', async (t) => {
  const { pending, subscribe, queue, requests, deliver, env, notice, event, mail, decide } = setup(t)
  const { id, approve } = await pending('uncertain')
  const capture = env.PUBLICATION_EMAIL.send
  env.PUBLICATION_EMAIL.send = async (message) => {
    await capture(message)
    throw Error('Delivery uncertain')
  }
  await subscribe(id)
  await deliver(queue[0])
  await deliver(queue[0])
  assert.equal(notice(id).error, 'CONFIRMATION_UNCERTAIN')
  assert.equal(requests.length, 1)
  await approve()
  await afterReview(event, { id })
  assert.equal(mail.length, 0)
  env.PUBLICATION_EMAIL.send = capture
  const [key, token] = new URL(htmlLinks(requests[0].html)[0]).hash.slice(1).split('.')
  await decide({ id: key, token, action: 'confirm' })
  await deliver(queue[1])
  assert.equal(mail.length, 1)
})

test('withdrawal terminates a late confirmation even when the reviewed listing is restored', async (t) => {
  const { pending, event, sqlite, invite, decide, queue, deliver, requests, mail, finished, subscribe } = setup(t)
  const { id, approve } = await pending('late', candidate)
  const { projectId } = await approve()
  await afterReview(event, { id, approval })
  const invitation = await invite(id, corrected.email)
  sqlite.exec("update projects set published_at=null; update projects set published_at=unixepoch()")
  finished(id, 'closed')
  await assert.rejects(decide(invitation.confirm), /NOT_FOUND/)
  await afterReview(event, { id, approval })
  await deliver(invitation.body)
  assert.equal(queue.length, 0)
  const alias = await pending('other-link', candidate)
  await alias.approve(projectId)
  await afterReview(event, { id: alias.id, approval })
  finished(alias.id, 'closed')
  assert.equal(requests.length, 1)
  assert.equal(mail.length, 0)
  await assert.rejects(subscribe(alias.id), /NOT_FOUND/)
})

test('declining limits repeated invitations through independent jobs and approved aliases', async (t) => {
  const { pending, event, db, env, sqlite, invite, decide, queue, deliver, requests, mail, finished, subscribe } = setup(t)
  const first = await pending('decline-source', candidate)
  const alias = await pending('decline-alias', candidate)
  const outstanding = await pending('outstanding')
  await subscribe(outstanding.id, { ...active, email: corrected.email })
  const stale = queue.shift()
  const { projectId } = await first.approve()
  await afterReview(event, { id: first.id, approval })
  const consent = await invite(first.id, corrected.email)
  await decide(consent.decline)
  await deliver(stale)
  await alias.approve(projectId)
  await afterReview(event, { id: alias.id, approval })
  finished(alias.id, 'closed')
  assert.equal(queue.length, 0)
  assert.equal(requests.length, 1)
  assert.equal(mail.length, 0)
  const suppression = () => sqlite.prepare("select count(*) n from submission_rate_limits where bucket_key like 'notice-declined:%'").get().n
  assert.equal(suppression(), 1)
  sqlite.exec("update submission_rate_limits set window_started_at=1 where bucket_key like 'notice-declined:%'")
  await maintainNotifications(db, env)
  assert.equal(suppression(), 0)
})
