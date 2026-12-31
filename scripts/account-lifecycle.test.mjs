import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import { setup, origin, syncLocalUser, manage, review, publish, post, receipt, approve, profile, credits, target, claim, edit, project, author, web } from './account-fixture.mjs'
import { createTestDatabase, migrationFiles, applyTestMigrations } from './test-database.ts'
const { getDatabase } = await import('../server/database/client.ts')
const { getPublishedProjectBySlug } = await import('../server/services/projects.ts')
const { getPublishedBuilderBySlug } = await import('../server/services/builders.ts')
const { discover } = await import('../server/services/discover.ts')
const { sitemapEntries } = await import('../server/services/sitemap.ts')
const { renderSitemapXml } = await import('../shared/indexing.ts')
const { projectGraph, builderGraph, serializeGraph } = await import('../shared/geo.ts')
const { myManagement } = await import('../server/services/claims.ts')
const resources = (await import('../server/api/admin/resources.get.ts')).default
const follow = (await import('../server/api/admin/follow-up.post.ts')).default
const { retryAccountCleanup } = await import('../server/services/account-cleanup.ts')
const { purgeClosedReviews } = await import('../server/services/review-retention.ts')
const { reviewFollowUp, reviewContext } = await import('../server/services/web-progress.ts')
const { deliver, expireIntake, accept, consume, limits } = await import('../server/services/agent/intake.ts')
const { addSubmissionEmail } = await import('../server/services/submission-email.ts')
const { deliverPublicationEmail, decideNotification, afterReview } = await import('../server/services/publication-email.ts')
const { approveSubmission } = await import('../server/services/submissions.ts')
// Exercise real page metadata and graph functions without rendering Nuxt.
const ht = registerHooks({
  resolve(s, c, next) {
    if (s === '#imports') return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent('export const useRoute=()=>globalThis.rt,useHead=f=>globalThis.head=f(),useState=k=>({value:k===\'allow-index\'?true:null}),useSeoMeta=m=>globalThis.meta=m'),
    }
    if (s.startsWith('~~/') || s.startsWith('~/')) return {
      shortCircuit: true,
      url: new URL((s.startsWith('~~/') ? '../' : '../app/') + s.split('/').slice(1).join('/') + '.ts', import.meta.url).href,
    }
    return next(s, c)
  },
})
const { usePageMeta } = await import('../app/composables/usePageMeta.ts')
const { seo } = await import('../app/config/seo.ts')
const access = (await import('../server/api/auth/access.get.ts')).default
ht.deregister()
const ok = (r) => {
  assert.ok(r.success, JSON.stringify([r.status, r.code, r.error?.code]))
  return r.data
}
async function pair({ call, value }, submitter = 'a') {
  const res = await call(post, submitter, web({
    project,
    author: {
      ...author,
      profile: {
        ...author.profile,
        type: 'Person',
        bio: 'Self supplied biography',
        websiteUrl: 'https://creator.example',
      },
    },
  }))
  const [p, b] = ok(res).receipts
  ok(await call(approve, 'r', { ...project, websiteUrl: origin, slug: 'new' }, p.id))
  ok(await call(profile, 'r', { action: 'approve' }, b.id))
  const pid = await value(`select id from projects where slug='new'`),
    bid = await value(`select id from builders where slug='new'`)
  ok(await call(credits, 'r', { action: 'verify', projectId: pid, builderId: bid, evidence: 'Verified public source', publicSource: 'https://creator.example/work' }))
  return { pid, bid }
}

async function allowProfile(call, actor, id) {
  ok(await call(review, 'r', { id, revision: 1, action: 'verify-person', confirmed: true }))
  ok(await call(manage, actor, { id, revision: 2, action: 'publish-profile', confirmed: true, consent: true }))
}

test('one admin can submit, claim, verify and review edits to their own project and personal profile', async (t) => {
  const ctx = await setup(t)
  const { call, event, value, run } = ctx
  const db = getDatabase(event('r'))
  const { pid, bid } = await pair(ctx, 'r')
  const work = () => getPublishedProjectBySlug(db, 'new')
  const person = () => getPublishedBuilderBySlug(db, 'new')
  const take = async (kind, target) => {
    const { id } = ok(await call(manage, 'r', { ...claim, kind, target }))
    ok(await call(review, 'r', { id, revision: 0, action: 'approve', confirmed: true }))
    return id
  }
  await take('project', pid)
  const id = await take('credit', (await work()).credit.id)
  assert.equal(await value("select count(*) from claim_requests where user_id='r' and reviewer='r' and status='approved'"), 2)
  assert.equal((await work()).claimStatus, 'claimed')

  const consent = { action: 'publish-profile', id, confirmed: true, consent: true }
  assert.equal((await call(manage, 'r', { ...consent, revision: 1 })).success, false)
  ok(await call(review, 'r', { id, revision: 1, action: 'verify-person', confirmed: true }))
  assert.equal(await value('select identity_verified_by from claim_requests where builder_id is not null'), 'r')
  assert.equal(await person(), null)
  await run("update users set role='user' where id='r'")
  assert.equal((await call(manage, 'r', { ...consent, revision: 2 })).success, false)
  await run("update users set role='admin' where id='r'")
  ok(await call(manage, 'r', { ...consent, revision: 2 }))
  assert.equal((await work()).builders[0].id, bid)
  assert.equal((await person()).projects[0].id, pid)

  for (const [kind, target, read, field] of [['project', pid, work, 'description'], ['builder', bid, person, 'bio']]) {
    const before = (await read())[field]
    const description = 'Updated ' + kind
    const change = ok(await call(manage, 'r', { ...edit, kind, target, name: 'New', description }))
    assert.equal((await read())[field], before)
    ok(await call(publish, 'r', { action: 'approve', id: change.id, kind, target, confirmed: true }))
    assert.equal((await read())[field], description)
  }
  assert.equal(await value("select count(*) from publication_changes where author='r' and reviewer='r' and claim_id is not null and status='approved'"), 2)
})

test('T1 project and sourced credit persist while each person must independently authorize publication', async (t) => {
  const ctx = await setup(t),
    { call, value, event, disable, db } = ctx,
    orm = getDatabase(event('a'))
  const { pid, bid } = await pair(ctx)
  async function take(actor) {
    for (const [kind, id] of [['project', pid], ['builder', bid]]) {
      const ask = ok(await call(manage, actor, { ...claim, kind, target: id }))
      ok(await call(review, 'r', { id: ask.id, revision: 0, action: 'approve', confirmed: true }))
      if (kind === 'builder') await allowProfile(call, actor, ask.id)
    }
    assert.equal((await myManagement(orm, actor)).resources.length, 2)
  }
  const snapshot = async (status) => {
    const p = await getPublishedProjectBySlug(orm, 'new'),
      b = await getPublishedBuilderBySlug(orm, 'new')
    assert.equal(p.claimStatus, status)
    assert.equal(b.claimStatus, status)
    assert.equal(p.builders[0].id, bid)
    assert.deepEqual(b.projects.map((x) => x.id).sort(), [pid, 'p'].sort())
    assert.equal(b.bio, 'Self supplied biography')
    const row = (await discover(orm, { seed: 'test' })).projects.find((x) => x.id === pid)
    assert.equal(row.claimStatus, status)
    const xml = renderSitemapXml(seo.site.url, await sitemapEntries(orm))
    const graphs = [serializeGraph(projectGraph(p)), serializeGraph(builderGraph(b))]
    for (const [kind, record] of [['product', p], ['builder', b]]) {
      const path = '/' + kind + '/new'
      globalThis.rt = {
        query: {},
        path,
      }
      usePageMeta(() => seo.pages[kind](record))
      const url = seo.site.url + path
      assert.equal(globalThis.head.link[0].href, url)
      assert.equal(globalThis.meta.robots(), 'index, follow')
      assert.ok(xml.includes(url))
      assert.ok(graphs.every((g) => g.includes(url)))
    }
    return [pid, bid, p.publishedAt, b.publishedAt, xml, ...graphs, await value(`select published_at from projects where slug='new'`), await value(`select published_at from builders where slug='new'`)]
  }
  ok(await call(credits, 'r', { action: 'verify', projectId: 'p', builderId: bid, evidence: 'Independent work' }))
  await take('a')
  const before = await snapshot('claimed')
  ok(await call(manage, 'a', { ...edit, target: pid }))
  const pending = ok(await call(manage, 'a', claim))
  await disable('a')
  await disable('a')
  assert.deepEqual(await access(event('a')), { signedIn: false, admin: false })
  assert.equal((await call(manage, 'a', { ...edit, target: pid })).status, 403)
  assert.equal((await call(review, 'r', { action: 'approve', confirmed: true, id: pending.id, revision: 0 })).success, false)
  assert.equal(await value(`select count(*) from claim_requests where user_id='a' and status='revoked' and evidence is null`), 3)
  assert.equal(await value(`select count(*) from publication_changes where status='rejected' and patch is null`), 1)
  assert.equal(await value('select count(*) from web_receipts'), 0)
  assert.equal(await value(`select count(*) from builder_submissions where submitted_by is null and status='approved' and profile='{}' and source_url=''`), 1)
  assert.equal(await value(`select count(*) from submissions where submitted_by is null and status='approved'`), 1)
  assert.equal(await value(`select count(*) from project_builders where evidence='Verified public source'`), 1)
  const privacy = (await reviewContext(orm)).privacy
  assert.equal(privacy.length, 1)
  assert.equal(privacy[0].builderId, bid)
  const done = { action: 'profile-reviewed', id: privacy[0].id }
  assert.equal((await call(follow, 'b', done)).status, 403)
  ok(await call(follow, 'r', done))
  assert.equal((await myManagement(orm, 'a')).resources.length, 0)
  assert.equal(await getPublishedBuilderBySlug(orm, 'new'), null)
  const remaining = await getPublishedProjectBySlug(orm, 'new')
  assert.equal(remaining.claimStatus, 'unclaimed')
  assert.deepEqual(remaining.builders, [])
  assert.equal(remaining.credit.sourceUrl, 'https://creator.example/work')
  assert.ok(!serializeGraph(projectGraph(remaining)).includes('/builder/new'))
  assert.ok(!renderSitemapXml(seo.site.url, await sitemapEntries(orm)).includes('/builder/new'))
  await take('b')
  await disable('a')
  const after = await snapshot('claimed')
  assert.deepEqual(after.slice(0, 4), before.slice(0, 4))
  assert.equal(after[7], before[7])
  assert.equal((await reviewContext(orm)).privacy.length, 0)
  assert.equal((await myManagement(orm, 'b')).resources.length, 2)
  assert.deepEqual((await db.prepare('pragma foreign_key_check').all()).results, [])
})

test('T2 independent release, pending removal and resolution', async (t) => {
  const ctx = await setup(t),
    { call, grant, event, disable, value } = ctx,
    orm = getDatabase(event('r'))
  await grant()
  const id = await value('select id from claim_requests')
  ok(await call(manage, 'a', edit))
  ok(await call(manage, 'a', { action: 'release', confirmed: true, id, revision: 1 }))
  assert.equal((await getPublishedProjectBySlug(orm, 'project')).claimStatus, 'unclaimed')
  assert.equal(await value(`select disabled_at from users where id='a'`), null)
  const { bid } = await pair(ctx)
  const ask = ok(await call(manage, 'b', { ...claim, kind: 'builder', target: bid }))
  ok(await call(review, 'r', { id: ask.id, revision: 0, action: 'approve', confirmed: true }))
  await allowProfile(call, 'b', ask.id)
  ok(await call(post, 'a', web({
    change: { action: 'update', targetType: 'project', targetId: 'p', reason: 'Fix', sourceUrl: origin },
  })))
  for (const [targetType, targetId] of [['project', 'p'], ['builder', bid]]) {
    const change = { action: 'removal', targetType, targetId, reason: 'Privacy review test@example.org', sourceUrl: targetType === 'project' ? 'https://project.example' : origin }
    const [r] = ok(await call(post, 'a', web({ change }))).receipts
    if (targetType === 'project') await reviewFollowUp(orm, 'r', { action: 'resolve', id: r.id, feedback: 'Received' })
  }
  assert.equal(await value(`select count(*) from web_receipts where decision='approved'`), 1)
  assert.equal(await value(`select count(*) from web_receipts where kind='removal' and decision='pending'`), 1)
  assert.ok((await reviewContext(orm)).web.some((x) => x.reason === 'Privacy review test@example.org'))
  assert.equal(await getPublishedProjectBySlug(orm, 'project'), null)
  await disable('a')
  await disable('a')
  assert.equal(await value('select count(*) from web_receipts where detached=1 and owner is null and contact is null and code_hash is null and feedback is null'), 2)
  assert.equal(await value(`select count(*) from web_receipts where kind='update'`), 0)
  const rows = ok(await call(resources, 'r', {})).web
  assert.equal(rows.length, 2)
  assert.doesNotMatch(JSON.stringify(rows), /test@example|Received/)
  assert.equal(rows.find(row => row.decision === 'approved').sourceUrl, 'https://project.example')
  assert.ok(rows.some((row) => row.decision === 'approved' && row.decidedAt))
  const pending = rows.find((row) => row.decision === 'pending')
  assert.ok(pending.reason.includes('Privacy'))
  assert.equal(pending.sourceUrl, null)
  const decision = { action: 'resolve', id: pending.id, feedback: 'Decision' }
  assert.equal((await call(resources, 'b', {})).status, 403)
  assert.equal((await call(follow, 'b', decision)).status, 403)
  for (const actor of ['b', null, 'a']) assert.equal((await call(receipt, actor, { action: 'read', id: pending.id })).success, false)
  ok(await call(follow, 'r', decision))
  assert.equal(await value(`select count(*) from web_receipts where reviewed_by='r' and decision='approved' and decided_at is not null and feedback is null`), 2)
  assert.equal(await value(`select count(*) from publication_changes where status='rejected' and patch is null`), 1)
  assert.equal(await getPublishedProjectBySlug(orm, 'project'), null)
  assert.equal(await getPublishedBuilderBySlug(orm, 'new'), null)
  assert.ok((await getPublishedProjectBySlug(orm, 'new')).credit)
})

test('T3 historical data and pending Web', async (t) => {
  const { run, value, call, event, disable } = await setup(t),
    orm = getDatabase(event('a'))
  await run(`update users set primary_email='test@example.org' where id='a'`)
  await run(`insert into billing_customers(id,user_id,provider,provider_customer_id,email_snapshot,created_at,updated_at) values('customer','a','creem','provider_test','test@example.org',1,1)`)
  await run(`insert into agent_tokens(id,owner,name,digest,scopes,created,expires) values('t','a','test','synth','[]',1,unixepoch()+86400)`)
  await run('insert into agent_jobs(id,owner,token_id,operation,idem_key,payload,state,created,entity) values(\'old\',\'a\',\'t\',\'project\',\'historic\',\'{"name":"legacy"}\',\'queued\',1,\'project:legacy\')')
  await run('insert into submissions(id,url,normalized_url,status,submitted_by,submitted_at,evidence) values(\'historical\',\'https://other.example\',\'https://other.example/\',\'pending\',\'a\',1,\'legacy evidence\')')
  ok(await call(post, 'a', web({
    project,
    author: {
      ...author,
      profile: { ...author.profile, bio: 'synthetic contact' },
    },
  })))
  await disable('a')
  let ack = 0
  await deliver(orm, {
    body: { v: 1, id: 'old' },
    attempts: 1,
    ack() {
      ack++
    },
    retry: assert.fail,
  })
  await expireIntake(orm)
  assert.equal(ack, 1)
  assert.equal(await value(`select primary_email from users where id='a'`), null)
  assert.equal(await value('select email_snapshot from billing_customers'), null)
  assert.ok(await value('select revoked from agent_tokens'))
  assert.ok(await value(`select agent_disabled_at from users where id='a'`))
  assert.equal(await value(`select count(*) from agent_jobs where state='failed' and entity is null and payload='{}'`), 1)
  assert.equal(await value('select count(*) from submissions'), 2)
  assert.equal(await value(`select count(*) from submissions where submitted_by='a' and status='pending' and evidence is not null`), 0)
  assert.equal(await value(`select count(*) from submissions where submitted_by is null and status='rejected' and evidence is null`), 2)
  assert.equal(await value(`select count(*) from builder_submissions where status='rejected' and submitted_by is null and evidence is null and profile='{}' and source_url=''`), 1)
})

test('T4 independent anonymous notification and queued job', async (t) => {
  const { run, value, event, disable } = await setup(t),
    evt = event('a'),
    orm = getDatabase(evt),
    queue = [],
    mail = []
  await run(`update users set primary_email='test@example.org' where id='a'`)
  const env = Object.assign(evt.context.cloudflare.env, {
    APP_URL: origin,
    PUBLICATION_EMAIL_ENABLED: 'true',
    PUBLICATION_EMAIL_FROM: 'sender@notify.example',
    INTAKE_QUEUE: { send: async (body) => queue.push(body) },
    PUBLICATION_EMAIL: {
      send: async (m) => {
        mail.push(m)
        return { messageId: randomUUID() }
      },
    },
  })
  const start = async (url) => (await accept(orm, env.INTAKE_QUEUE, 'test', 'project', { ...project, projectUrl: url, sourceUrl: url, batchId: 'fixture', confirmed: true, adultTermsAccepted: true, idempotencyKey: randomUUID() }, limits({}), origin, env)).url.split('/').at(-1)
  const id = await start(origin)
  const second = await start('https://second.example')
  await consume(orm, id)
  await addSubmissionEmail(orm, id, { email: 'test@example.org', confirmed: true }, 'bucket', 'active', env)
  const send = (body) => deliverPublicationEmail(orm, env, {
    body,
    attempts: 1,
    ack() {},
    retry: assert.fail,
  })
  await send(queue.find((x) => x.confirmation))
  assert.equal(mail.length, 1)
  const link = new URL(mail[0].html.match(/href="([^"]+)"/)[1])
  const [key, token] = link.hash.slice(1).split('.')
  await disable('a')
  await consume(orm, second)
  assert.equal(await value(`select count(*) from agent_jobs where owner is null and state='succeeded'`), 2)
  const consent = () => decideNotification(orm, env, { id: key, token, action: 'confirm' })
  await consent()
  await assert.rejects(consent(), /NOT_FOUND/)
  await approveSubmission(orm, {
    submissionId: id,
    now: new Date(),
    reviewerId: 'r',
    draft: { slug: 'independent', websiteUrl: origin, name: 'Independent', category: 'Design', stage: 'Building' },
  })
  await afterReview(evt, { id })
  await send(queue.find((x) => x.v === 3 && !x.confirmation))
  assert.equal(mail.length, 2)
  assert.equal(await value('select count(*) from claim_requests'), 0)
  assert.equal(await value('select count(*) from users where disabled_at is not null'), 1)
})

test('T5 signed deletion between admin proposal and second review, needs_info', async (t) => {
  const { value, call, run, disable, event } = await setup(t)
  const c = ok(await call(manage, 'a', claim))
  ok(await call(review, 'r', { action: 'request', confirmed: true, id: c.id, revision: 0, feedback: 'more proof' }))
  await disable('a')
  assert.equal(await value(`select count(*) from claim_requests where status='revoked' and feedback is null`), 1)
  await run(`update users set role='admin' where id='b'`)
  const request = ok(await call(publish, 'r', edit))
  await disable('r')
  assert.equal(await value(`select role from users where id='r'`), 'user')
  assert.equal((await access(event('r'))).admin, false)
  const decision = { ...target, id: request.id, action: 'approve' }
  assert.equal((await call(publish, 'r', decision)).status, 403)
  assert.equal(await value(`select count(*) from publication_changes where claim_id is null and status='pending'`), 1)
  ok(await call(publish, 'b', decision))
  assert.equal(await value('select name from projects'), 'Review')
})

test('T6 provider sync conflict and conditional delivery window', async (t) => {
  const { event, value, call, disable } = await setup(t)
  t.after(() => {
    delete globalThis.testClerkSnapshot
  })
  globalThis.testClerkSnapshot = async () => ({ id: 'user_other', createdAt: 1, updatedAt: 1 })
  await assert.rejects(syncLocalUser(event('a')), { code: 'INTERNAL_ERROR' })
  globalThis.testClerkSnapshot = async () => {
    throw new Error('mock unavailable')
  }
  await assert.rejects(syncLocalUser(event('a')), { code: 'SERVICE_UNAVAILABLE' })
  assert.equal((await call(manage, 'a', claim)).status, 503)
  globalThis.testClerkSnapshot = async (id) => ({ id, createdAt: 1, updatedAt: 1, locked: true })
  await assert.rejects(syncLocalUser(event('a')), { code: 'UNAUTHORIZED' })
  assert.equal(await value('select count(*) from users'), 3)
  assert.equal(await value(`select disabled_at from users where id='a'`), null)
  assert.equal((await access(event('a'))).signedIn, true)
  assert.equal((await call(manage, 'a', claim)).status, 401)
  assert.equal(await value('select count(*) from account_cleanup'), 0)
  delete globalThis.testClerkSnapshot
  ok(await call(manage, 'a', claim))
  await disable('a')
  assert.equal((await access(event('a'))).signedIn, false)
  assert.equal((await call(manage, 'a', claim)).status, 403)
  assert.equal(await value('select status from claim_requests'), 'revoked')
})

test('T7 late approval after owner deletion does not create projects', async (t) => {
  const { call, disable, value, beforeBatch } = await setup(t)
  const [p, b] = ok(await call(post, 'a', web({ project, author }))).receipts
  beforeBatch(() => disable('a'))
  const res = await call(approve, 'r', { ...project, websiteUrl: origin, slug: 'new' }, p.id)
  assert.equal(res.success, false)
  assert.equal((await call(profile, 'r', { action: 'approve' }, b.id)).success, false)
  assert.equal(await value('select count(*) from projects'), 1)
  assert.equal(await value('select count(*) from builders'), 0)
  assert.equal(await value('select status from submissions'), 'rejected')
  assert.equal(await value('select status from builder_submissions'), 'rejected')
})

test('T8 admin nonreceipt intake remains for separate review', async (t) => {
  const { run, call, disable, value } = await setup(t)
  const ap = (await import('../server/api/admin/submissions/index.post.ts')).default
  const ab = (await import('../server/api/admin/builder-submissions/index.post.ts')).default
  await run(`update users set role='admin' where id='b'`)
  ok(await call(ap, 'r', project))
  ok(await call(ab, 'r', { ...author, projectId: 'p' }))
  assert.equal(await value('select count(*) from web_receipts'), 0)
  await disable('r')
  assert.equal(await value('select count(*) from submission_rate_limits where bucket_key in (\'write:admin:r\',\'project:admin:r\')'), 0)
  assert.equal(await value(`select count(*) from submissions where submitted_by='r' and status='pending'`), 1)
  assert.equal(await value(`select count(*) from builder_submissions where submitted_by='r' and status='pending' and evidence is not null`), 1)
  const id = await value('select id from submissions')
  ok(await call(approve, 'b', { ...project, websiteUrl: origin, slug: 'new' }, id))
  assert.equal(await value('select count(*) from projects'), 2)
  assert.equal(await value('select count(*) from claim_requests'), 0)
})

test('T9 approval in progress as applicant is deleted', async (t) => {
  const { value, call, beforeSingleDecision, disable } = await setup(t)
  const c = ok(await call(manage, 'a', claim))
  beforeSingleDecision(() => disable('a'))
  const result = await call(review, 'r', { action: 'approve', id: c.id, revision: 0, confirmed: true })
  assert.equal(result.success, false)
  assert.equal(await value('select status from claim_requests'), 'revoked')
})

test('T10 synthetic checkout in progress across deletion with mock only', async (t) => {
  const { value, run, disable, event } = await setup(t)
  const { assertCreemPaymentEnabled } = await import('../server/services/billing-checkout.ts')
  assert.throws(() => assertCreemPaymentEnabled(false), { code: 'SERVICE_UNAVAILABLE' })
  const e = event('a'),
    orm = getDatabase(e)
  e.context.cloudflare.env.APP_URL = origin
  for (const line of readFileSync('database/catalog.sql', 'utf8').split('\n').filter((x) => x.startsWith('INSERT '))) await run(line)
  await run('update billing_products set active=1')
  await run(`update billing_prices set active=1, provider_product_id='mock_'||id`)
  await run(`update users set primary_email='test@example.org',email_verified=1 where id='a'`)
  const user = await orm.query.users.findFirst({
    where: (u, { eq }) => eq(u.id, 'a'),
  })
  let mocked = false,
    post = 0
  const hooks = registerHooks({
    resolve(s, c, next) {
      if (s === '../providers/creem') {
        mocked = true
        return {
          shortCircuit: true,
          url: 'data:text/javascript,' + encodeURIComponent('export const validateCreemProduct=()=>globalThis.auditValidate(),createValidatedCreemCheckout=(e,x)=>globalThis.auditCreate(x)'),
        }
      }
      return next(s, c)
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis.auditValidate
    delete globalThis.auditCreate
  })
  globalThis.auditValidate = async () => {
    await disable('a')
    return 'ok'
  }
  globalThis.auditCreate = async (x) => {
    assert.equal(x.customerEmail, 'test@example.org')
    post++
    return { kind: 'accepted', checkoutId: 'mock', checkoutUrl: 'https://checkout.example' }
  }
  const { initiateCheckout } = await import('../server/utils/zBilling/application/create-checkout.ts?audit')
  assert.ok(mocked)
  await assert.rejects(initiateCheckout({ event: e, database: orm, localUser: user, priceCode: 'credit_pack_5_usd', idempotencyKey: randomUUID() }), { code: 'UNAUTHORIZED' })
  assert.equal(post, 0)
  assert.equal(await value(`select count(*) from users where id='a' and disabled_at is not null and primary_email is null`), 1)
  assert.equal(await value(`select count(*) from billing_orders where user_id='a'`), 0)
})

test('signed failures block access before cleanup and scheduled retries finish exactly once', async (t) => {
  const { run, grant, disable, event, value, call } = await setup(t)
  const db = getDatabase(event('a'))
  await grant()
  const [draft] = ok(await call(post, 'a', web({ project }))).receipts
  await run('create trigger interrupt_cleanup before update of evidence on claim_requests begin select raise(abort, \'private failure\'); end')
  await assert.rejects(disable('a'), { statusCode: 503 })
  assert.equal(await value('select completed from account_cleanup'), null)
  assert.equal(await value('select status from claim_requests'), 'approved')
  assert.equal((await access(event('a'))).signedIn, false)
  assert.equal((await call(manage, 'a', edit)).status, 401)
  assert.equal((await getPublishedProjectBySlug(db, 'project')).claimStatus, 'unclaimed')
  assert.equal((await call(approve, 'r', { ...project, websiteUrl: origin, slug: 'new' }, draft.id)).success, false)
  await retryAccountCleanup(db)
  assert.equal(await value('select attempts from account_cleanup'), 2)
  await run('drop trigger interrupt_cleanup')
  await retryAccountCleanup(db)
  await disable('a', false)
  await retryAccountCleanup(db)
  assert.equal(await value('select count(*) from account_cleanup where completed is not null and deleted=1 and attempts=3'), 1)
  assert.equal(await value(`select count(*) from claim_requests where revision=2 and status='revoked'`), 1)
})

test('ban closes only owned jobs, keeps uncertain handoffs separate and preserves audit times', async (t) => {
  const { run, value, disable } = await setup(t)
  await run(`insert into agent_tokens(id,owner,name,digest,scopes,created,expires,revoked)
    values ('a','a','token','d1','[]',1,30,null),('prior','a','prior','d2','[]',1,30,5),('b','b','other','d3','[]',1,30,null)`)
  await run(`insert into agent_jobs(id,owner,token_id,operation,idem_key,payload,entity,state,created,sent)
    values ('active','a','a','project','1','private','one','unsent',1,null),
           ('lease','a','a','builder','2','private','two','unsent',1,2),
           ('done','a','a','project','3','private',null,'succeeded',1,2),
           ('other','b','b','project','4','other','four','queued',1,2)`)
  await run(`insert into submission_notifications(id,job_id,email,state,updated_at)
    values ('n1','active','test@example.org','queued',1),('n2','done','test@example.org','sending',1)`)
  await disable('a', false)
  const revoked = await value(`select revoked from agent_tokens where id='a'`)
  assert.ok(revoked)
  await disable('a')
  assert.equal(await value(`select revoked from agent_tokens where id='a'`), revoked)
  assert.equal(await value(`select revoked from agent_tokens where id='prior'`), 5)
  assert.equal(await value(`select revoked from agent_tokens where id='b'`), null)
  assert.equal(await value(`select count(*) from agent_jobs where owner='a' and payload='{}'`), 3)
  assert.equal(await value(`select count(*) from agent_jobs where id='lease' and error='HANDOFF_UNCERTAIN' and sent=2`), 1)
  assert.equal(await value(`select state from agent_jobs where id='done'`), 'succeeded')
  assert.equal(await value(`select state from agent_jobs where id='active'`), 'failed')
  assert.equal(await value(`select payload from agent_jobs where id='other'`), 'other')
  assert.equal(await value(`select state from submission_notifications where id='n1'`), 'closed')
  assert.equal(await value(`select state from submission_notifications where id='n2'`), 'sending')
  assert.equal(await value('select count(*) from submission_notifications where email is not null'), 0)
})

test('0015 to 0016 preserves original requests, ownership, guest access, financial and directory data', async (t) => {
  const { database, sqlite, close } = createTestDatabase(migrationFiles.filter((f) => f < '0016'))
  t.after(close)
  sqlite.exec(`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at)
    values('a','user_a','user',1,1,1),('r','user_r','admin',1,1,1);
    insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values ('p','project','Original','https://project.example','https://project.example/','Design','Building',1,1,1);
    insert into builders(id,slug,name,published_at,created_at) values('b','maker','Maker',1,1);
    insert into project_builders(project_id,builder_id,verified_by,verified_at) values('p','b','r',1);
    insert into billing_customers(id,user_id,provider,provider_customer_id,created_at,updated_at) values('c','a','creem','test',1,1);
    insert into submissions(id,url,normalized_url,status,submitted_by,submitted_at)
      values('platform','https://new.example','https://new.example/','pending','r',1);
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,code_hash,created_at,relationship,target_type,target_id,reason,decision,reviewed_by)
    values('open','removal','1',0,'x','a',null,1,'creator','project','p','private text','pending',null),
          ('closed','removal','2',0,'y','a',null,1,'creator','builder','b','private text','rejected','r'),
          ('guest','removal','3',0,'z',null,'digest',1,'recommender','project','p','guest','pending',null)`)
  const snapshot = () => sqlite.prepare('select * from projects cross join builders cross join project_builders cross join billing_customers').all()
  const before = snapshot()
  const upgrade = migrationFiles.filter((f) => f.startsWith('0016_'))
  assert.equal(upgrade.length, 1)
  sqlite.exec('begin')
  applyTestMigrations(sqlite, upgrade)
  sqlite.exec('rollback')
  assert.equal(sqlite.prepare('select count(*) n from web_receipts').get().n, 3)
  applyTestMigrations(sqlite, upgrade)
  assert.throws(() => applyTestMigrations(sqlite, upgrade), /already exists/)
  assert.equal(sqlite.prepare(`select institutional from submissions where id='platform'`).get().institutional, 1)
  assert.equal(sqlite.prepare('select count(*) n from web_receipts where detached=0 and decided_at is null').get().n, 3)
  assert.throws(() => sqlite.exec(`update web_receipts set owner=null where id='open'`), /web_authority/)
  assert.deepEqual(snapshot(), before)
  applyTestMigrations(sqlite, migrationFiles.filter(f => f.startsWith('0017_')))
  const migrated = snapshot()
  const { receiveAccountEvent } = await import('../server/services/account-cleanup.ts')
  await receiveAccountEvent(database, 'user_a', true)
  await receiveAccountEvent(database, 'user_a', true)
  assert.equal(sqlite.prepare(`select code_hash from web_receipts where id='guest'`).get().code_hash, 'digest')
  assert.equal(sqlite.prepare(`select count(*) n from web_receipts where detached=1 and reason not like '%private%'`).get().n, 2)
  assert.equal(sqlite.prepare(`select decision from web_receipts where id='closed' and reviewed_by='r'`).get().decision, 'rejected')
  assert.equal(sqlite.prepare(`select decision from web_receipts where id='open'`).get().decision, 'pending')
  assert.equal(await getPublishedBuilderBySlug(database, 'maker'), null)
  assert.equal((await reviewContext(database)).privacy.length, 0)
  assert.deepEqual(snapshot(), migrated)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal(sqlite.prepare('pragma quick_check').get().quick_check, 'ok')
})

test('A byline supports a claim without exposing the profile. Only the verified person can publish and withdraw', async (t) => {
  const ctx = await setup(t)
  const { call, event, value, disable } = ctx
  const db = getDatabase(event('a'))
  const { bid } = await pair(ctx)
  const project = () => getPublishedProjectBySlug(db, 'new')
  const hidden = async () => {
    const p = await project()
    assert.deepEqual(p.builders, [])
    assert.deepEqual(p.credit, { id: p.credit.id, name: 'New', sourceUrl: 'https://creator.example/work' })
    assert.doesNotMatch(JSON.stringify(p), /Self supplied biography|Verified public source/)
    assert.equal(await getPublishedBuilderBySlug(db, 'new'), null)
    assert.equal((await discover(db, { seed: 'privacy' })).projects.find(x => x.slug === 'new').builder, null)
    assert.ok(!renderSitemapXml(seo.site.url, await sitemapEntries(db)).includes('/builder/new'))
  }
  await hidden()
  const credit = (await project()).credit
  const { id } = ok(await call(manage, 'b', { ...claim, kind: 'credit', target: credit.id }))
  const action = (actor, revision, consent = true) => call(manage, actor,
    { action: 'publish-profile', confirmed: true, id, revision, consent })
  ok(await call(review, 'r', { id, revision: 0, action: 'approve', confirmed: true }))
  assert.equal((await action('b', 1)).success, false)
  const before = (await myManagement(db, 'b')).resources[0]
  assert.equal(before.description, null)
  assert.deepEqual(before.profile.links, [])
  ok(await call(review, 'r', { id, revision: 1, action: 'verify-person', confirmed: true }))
  assert.equal((await action('b', 2, false)).success, false)
  assert.equal((await action('a', 2)).success, false)
  assert.equal((await action('r', 2)).success, false)
  await hidden()
  ok(await action('b', 2))
  assert.equal((await project()).builders[0].id, bid)
  assert.equal((await action('b', 2)).success, false)
  ok(await call(manage, 'b', { id, revision: 3, action: 'hide-profile', confirmed: true }))
  await hidden()
  assert.equal((await action('b', 2)).success, false)
  ok(await action('b', 4))
  await disable('a') // a recommended this person, b supplied consent
  assert.ok(await getPublishedBuilderBySlug(db, 'new'))
  ok(await call(manage, 'b', { id, revision: 5, action: 'release', confirmed: true }))
  assert.ok(await getPublishedBuilderBySlug(db, 'new'))
  await disable('b')
  await hidden()
  assert.equal(await value('select count(*) from claim_requests where profile_consented_at is not null'), 0)
})

test('Credit removal is atomic, scoped to a single pair and never applies to a replacement', async (t) => {
  const ctx = await setup(t)
  const { call, value, event, run } = ctx
  const { pid, bid } = await pair(ctx)
  const db = getDatabase(event('r'))
  const target = { projectId: pid, builderId: bid }
  const verified = { action: 'verify', evidence: 'Private notes', publicSource: 'https://creator.example/another' }
  ok(await call(credits, 'r', { ...verified, projectId: 'p', builderId: bid }))
  const request = async () => {
    const work = await getPublishedProjectBySlug(db, 'new')
    const change = { action: 'removal', targetType: 'credit', targetId: work.credit.id, reason: 'Remove only credit', sourceUrl: origin }
    return ok(await call(post, 'a', web({ change }))).receipts[0].id
  }
  const decide = id => reviewFollowUp(db, 'r', { id, action: 'resolve', feedback: 'Verified' })
  const first = await request()
  ok(await call(credits, 'r', { ...target, action: 'unlink' }))
  ok(await call(credits, 'r', { ...target, ...verified }))
  await assert.rejects(decide(first))
  assert.equal(await value("select count(*) from web_receipts where decision='approved'"), 0)
  const second = await request()
  await run("create trigger fail_credit before delete on project_builders begin select raise(abort,'simulated failure'); end")
  await assert.rejects(decide(second))
  assert.equal(await value("select count(*) from web_receipts where decision='pending'"), 2)
  await run('drop trigger fail_credit')
  await decide(second)
  await assert.rejects(decide(second))
  assert.equal((await getPublishedProjectBySlug(db, 'new')).credit, undefined)
  assert.equal((await getPublishedProjectBySlug(db, 'project')).credit.name, 'New')
  assert.equal(await value("select count(*) from web_receipts where decision='approved'"), 1)
})

test('0017 hides historical personal and unclassified profiles without promoting private evidence', async (t) => {
  const { sqlite, database, close } = createTestDatabase(migrationFiles.filter(f => f < '0017'))
  t.after(close)
  for (const [id, type] of [['person', 'Person'], ['unknown', null], ['team', 'Team']]) {
    sqlite.prepare('insert into builders(id,slug,name,type,published_at,created_at,bio) values(?,?,?,?,1,1,?)')
      .run(id, id, id, type, 'preserve bio')
    sqlite.prepare(`insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
      values(?,?,?,?,?,'Design','Building',1,1,1)`).run(id, id, id, 'https://' + id + '.example', 'https://' + id + '.example/')
    sqlite.prepare('insert into project_builders(project_id,builder_id,verified_at,evidence) values(?,?,1,?)').run(id, id, 'private notes')
  }
  applyTestMigrations(sqlite, migrationFiles.filter(f => f.startsWith('0017_')))
  for (const id of ['person', 'unknown']) {
    assert.equal(await getPublishedBuilderBySlug(database, id), null)
    const work = await getPublishedProjectBySlug(database, id)
    assert.deepEqual(work.builders, [])
    assert.equal(work.credit, undefined)
  }
  assert.ok(await getPublishedBuilderBySlug(database, 'team'))
  assert.equal(sqlite.prepare("select count(*) n from builders where bio='preserve bio' and first_published_at=1").get().n, 3)
  assert.equal(sqlite.prepare("select count(*) n from project_builders where evidence='private notes' and public_source is null").get().n, 3)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('D1 retention rechecks disputes at commit and keeps active grants and MCP result references', async t => {
  const { grant, event, beforeBatch, run, value } = await setup(t)
  const db = getDatabase(event('r'))
  await grant()
  await run("update claim_requests set reviewed=1")
  await run(`insert into submissions(id,project_id,status,url,normalized_url,submitted_at,reviewed_at,evidence)
    values ('credit','p','approved','https://work.example','https://work.example/',1,1,'private')`)
  await run(`insert into agent_jobs(id,operation,idem_key,payload,state,created)
    values ('credit','project','key','{"projectId":"p","evidence":"private"}','succeeded',1)`)
  beforeBatch(() => run(`insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,target_type,target_id,decision)
    values ('remove','removal','batch',0,'hash','b',1,'creator','project','p','pending')`))
  await purgeClosedReviews(db)
  assert.equal(await value('select evidence from claim_requests'), claim.evidence)
  assert.equal(await value('select evidence from submissions'), 'private')
  assert.match(await value('select payload from agent_jobs'), /private/)
  await run("update web_receipts set decision='rejected',decided_at=unixepoch()")
  await purgeClosedReviews(db)
  assert.equal(await value("select count(*) from claim_requests where status='approved' and evidence is null"), 1)
  assert.equal(await value('select count(evidence) from submissions'), 0)
  const payload = JSON.parse(await value('select payload from agent_jobs'))
  assert.equal(payload.projectId, 'p')
  assert.equal(payload.evidence, undefined)
})
