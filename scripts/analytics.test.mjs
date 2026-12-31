import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sql } from 'drizzle-orm'
import { createTestDatabase } from './test-database.ts'
import { activitySummary, recordAction } from '../server/services/analytics.ts'
import { adminOverview } from '../server/services/admin-overview.ts'
import { reviewResources } from '../server/services/builder-submissions.ts'
import { listClaims } from '../server/services/claims.ts'
import { recordImpressions } from '../server/services/discover.ts'
import { publication } from '../server/services/publication.ts'
import { sitemapEntries } from '../server/services/sitemap.ts'

function setup(t) {
  const { database, sqlite, close } = createTestDatabase()
  t.after(close)
  for (const id of ['a', 'b', 'c']) {
    sqlite.prepare(`insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values(?,?,?,?,?,'Design','Building',unixepoch()-60,1,unixepoch()-60)`).run(id, id, id, 'https://' + id + '.example', 'https://' + id + '.example')
  }
  sqlite.exec(`insert into builders(type,id,slug,name,published_at,created_at) values('Team','owner','owner','Owner',1,1);
    insert into project_builders(project_id,builder_id,verified_at) values ('a','owner',1),('b','owner',1);`)
  return { db: database, sqlite }
}

test('overview uses UTC+8 midnight, first publication, distinct public profiles and only page visits', async (t) => {
  const { db, sqlite } = setup(t)
  const midnight = Date.parse('2025-12-30T16:00:00Z') / 1000
  sqlite.exec(`
    update projects set first_published_at=${midnight}-1, published_at=${midnight};
    update projects set first_published_at=${midnight} where id in ('a','c');
    update projects set published_at=null where id='c';
    update builders set first_published_at=${midnight};
    insert into discovery_events(id, session_hash, kind, resource, source, occurred) values
      ('1','x','page_view','home','direct',${midnight}-1),
      ('2','x','page_view','discover','direct',${midnight}),
      ('3','x','project_view','a','direct',${midnight}+1),
      ('4','x','builder_view','owner','direct',${midnight}+2),
      ('5','x','outbound_click','a','project',${midnight}+3),
      ('6','x','project_card_click','b','discover',${midnight}+4);
  `)
  assert.deepEqual(await adminOverview(db, midnight + 4), {
    projects: 2, builders: 1, newProjects: 1, newBuilders: 1, pageViews: 3,
    projectReviews: 0, builderReviews: 0, claims: 0, credits: 0, identities: 0, requests: 0, changes: 0,
    asOf: '2025-12-30T16:00:04.000Z',
  })
  assert.equal((await adminOverview(db, midnight + 86400)).pageViews, 0)
})

test('overview counts whole queues, aligns with credit and identity review, and excludes closed requests', async (t) => {
  const { db, sqlite } = setup(t)
  sqlite.exec(`
    insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values ('u','user','user',1,1,1);
    insert into builders(type,id,slug,name,created_at) values ('Person','maker','maker','Maker',1);
    insert into builder_submissions(id,slug,profile,source_url,project_id,builder_id,status,submitted_at) values
      ('pending','new','{}','https://new.example',null,null,'pending',1),
      ('approved','maker','{}','https://maker.example','c','maker','approved',1);
    insert into claim_requests(id,user_id,builder_id,status) values ('id','u','maker','approved');
    insert into claim_requests(id,user_id,project_id,status) values ('p','u','a','pending'),('q','u','b','needs_info');
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,decision) values
      ('r','update','batch',0,'f','u',1,'creator','pending'),('s','removal','batch',1,'g','u',1,'creator','rejected');
    insert into builder_privacy_reviews(id,builder_id,created) values ('v','maker',1);
    insert into publication_changes(id,kind,target,operation,author) values ('edit','project','a','edit','u');
  `)
  for (let i = 0; i < 25; i++) {
    sqlite.prepare("insert into submissions(id,url,normalized_url,status,submitted_at) values(?,?,?,'pending',1)").run(String(i), 'https://example.org/' + i, 'https://example.org/' + i)
  }
  const row = await adminOverview(db)
  assert.equal(row.projectReviews, 25)
  assert.equal(row.builderReviews, 1)
  assert.equal(row.claims, 1)
  assert.equal(row.requests, 2)
  assert.equal(row.changes, 1)
  assert.equal(row.identities, 1)
  assert.equal(row.credits, 1)
  assert.deepEqual((await listClaims(db, { status: 'identity' })).claims.map(c => c.id), ['id'])
  assert.equal((await reviewResources(db)).suggestions[0].builderId, 'maker')
  sqlite.exec(`
    update claim_requests set identity_verified_by='u' where id='id';
    insert into project_builders(project_id,builder_id,verified_at,public_source) values ('c','maker',1,'https://maker.example');
  `)
  assert.equal((await adminOverview(db)).identities, 0)
  assert.equal((await adminOverview(db)).credits, 0)
  assert.equal((await reviewResources(db)).suggestions.length, 0)
})

test('public page reports only accept allowlisted categories and deduplicate event IDs', async (t) => {
  const { db, sqlite } = setup(t)
  const page = { id: crypto.randomUUID(), analytics: true, session: crypto.randomUUID(), kind: 'page_view', resource: 'home', source: 'direct' }
  for (const extra of [{ resource: '/manage' }, { resource: 'admin' }, { resource: 'product' }, { resource: 'refund-policy' }, { via: 'a' }, { analytics: false }]) {
    await assert.rejects(recordAction(db, { ...page, ...extra }, 'test'), { code: 'INVALID_BODY' })
  }
  await recordAction(db, page, 'test')
  await recordAction(db, page, 'test')
  assert.equal(sqlite.prepare('select count(*) n from discovery_events').get().n, 1)
  assert.equal((await adminOverview(db)).pageViews, 1)
})

test('analytics counts distinct ordered consenting sessions and does not invent missing observations', async (t) => {
  const { db, sqlite } = setup(t)
  const blank = await activitySummary(db, 7)
  assert.equal(blank.ratios.outboundBase, 0)
  assert.ok(blank.first.every(item => item.seconds === null))
  const report = (session, kind, resource, source, via) => {
    const body = { analytics: true, session, id: crypto.randomUUID(), kind, resource, source, via }
    return Promise.all([recordAction(db, body, 'sample'), recordAction(db, body, 'sample')])
  }
  for (const cross of [true, false]) {
    const session = crypto.randomUUID()
    await recordImpressions(db, { session, ids: ['a', 'a'], analytics: true }, 'sample')
    await report(session, 'project_card_click', 'a', 'discover')
    await report(session, 'project_view', 'a', 'discover')
    await report(session, 'outbound_click', cross ? 'a' : 'b', 'project')
    await report(session, 'builder_view', 'owner', 'project', 'a')
    await report(session, 'project_view', cross ? 'b' : 'a', 'builder', 'owner')
    await report(session, 'project_view', 'missing', 'direct')
    assert.ok(!JSON.stringify(sqlite.prepare('select * from discovery_events').all()).includes(session))
  }
  const result = await activitySummary(db, 7)
  assert.deepEqual({ ...result.ratios }, { outbound: 1, outboundBase: 2, crossed: 1, crossBase: 2 })
  assert.equal(result.impressions, 2)
  assert.equal(result.covered, 1)
  assert.equal(result.projects, 3)
  assert.equal(result.builders, 1)
  assert.deepEqual(result.actions, { project_card_click: 2, project_view: 4, builder_view: 2, outbound_click: 2 })
  assert.equal(result.first.filter(item => item.seconds === null).length, 2)
  assert.ok(result.first.find(item => item.slug === 'a').seconds >= 60)
  sqlite.exec('update discovery_events set occurred=unixepoch()-700000')
  assert.deepEqual((await activitySummary(db, 7)).actions, {})
  assert.equal((await activitySummary(db, 30)).actions.project_view, 4)
  sqlite.exec('update discovery_events set occurred=1')
  await activitySummary(db, 30)
  assert.equal(sqlite.prepare('select count(*) n from discovery_events').get().n, 0)
})

test('consent, fixed shape, actor confirmation and revision guards fail closed', async (t) => {
  const { db } = setup(t)
  const input = { id: crypto.randomUUID(), session: crypto.randomUUID(), kind: 'project_view', source: 'direct', resource: 'a', analytics: true }
  for (const extra of [{ analytics: false }, { count: 5 }, { url: 'private' }, { occurred: 1 }, { source: 'other' }]) {
    await assert.rejects(recordAction(db, { ...input, ...extra }, 'test'), { code: 'INVALID_BODY' })
  }
  await db.run(sql`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values ('reviewer','reviewer','admin',1,1,1)`)
  const change = (action, args = {}) => publication(db, 'reviewer', { action, kind: 'builder', target: 'owner', confirmed: true, ...args })
  await assert.rejects(change('withdraw', { confirmed: false }))
  await assert.rejects(change('edit', { name: 'Owner', summary: '', description: '' }), { code: 'INVALID_BODY' })
  const edit = await change('edit', { name: 'Renamed', summary: 'New headline', description: 'New biography' })
  await assert.rejects(change('withdraw'))
  await change('reject', { id: edit.id })
  await assert.rejects(change('approve', { id: edit.id }))
  const hidden = await change('withdraw')
  await change('approve', { id: hidden.id })
  assert.equal((await sitemapEntries(db)).length, 3)
  const again = await change('restore')
  await change('approve', { id: again.id })
  assert.equal((await sitemapEntries(db)).length, 4)
})

test('mounted public views, trusted clicks and foreground consent keep distinct attribution', async (t) => {
  const { watch, effectScope, nextTick } = await import('vue')
  const { activeDetail, ads, preferences } = await import('../app/utils/site-ads.ts')
  const track = t.mock.method(ads, 'track', () => {})
  const scope = effectScope()
  const callbacks = {}
  const reports = []
  const path = { pathname: '/discover' }
  class Target {
    constructor(dataset) { this.dataset = dataset }
    closest() { return this }
  }
  const doc = { visibilityState: 'visible', addEventListener: (name, fn) => { callbacks[name] = fn } }
  const globals = { defineNuxtPlugin: fn => fn, useRouter: () => ({ afterEach: fn => { callbacks.route = fn } }),
    watch, nextTick, document: doc, location: path, Element: Target }
  Object.assign(globalThis, globals)
  t.after(() => {
    scope.stop()
    activeDetail.value = undefined
    preferences.value = { analytics: false, advertising: false }
    for (const key of Object.keys(globals)) delete globalThis[key]
  })
  const plugin = (await import('../app/plugins/activity.client.ts')).default
  const app = { hook: (name, fn) => { callbacks[name] = fn }, $recordActivity: row => reports.push(row) }
  scope.run(() => { plugin(app); callbacks['app:mounted']() })
  const visit = async (kind, id) => {
    const next = '/' + (kind === 'project' ? 'product' : 'builder') + '/' + id
    callbacks.route({ path: next }, { path: path.pathname, matched: [{}] })
    path.pathname = next
    activeDetail.value = { kind, id, slug: id }
    await nextTick()
  }
  const click = (dataset, isTrusted = true) => callbacks.click({ isTrusted, target: new Target(dataset) })
  await visit('project', 'no-consent')
  assert.equal(reports.length, 0)
  activeDetail.value = undefined
  path.pathname = '/discover'
  preferences.value = { analytics: true, advertising: false }
  await nextTick()
  click({ discoverCard: 'a' }, false)
  click({ discoverCard: 'a' })
  doc.visibilityState = 'hidden'
  await visit('project', 'a')
  assert.equal(reports.length, 2)
  doc.visibilityState = 'visible'
  callbacks.visibilitychange()
  callbacks.visibilitychange()
  click({ outbound: 'a', slug: 'a' })
  await visit('builder', 'owner')
  await visit('project', 'b')
  assert.deepEqual(reports.map(r => [r.kind, r.resource, r.source, r.via]), [
    ['page_view', 'discover', 'direct', undefined],
    ['project_card_click', 'a', 'discover', undefined], ['project_view', 'a', 'discover', undefined],
    ['outbound_click', 'a', 'project', undefined], ['builder_view', 'owner', 'project', 'a'],
    ['project_view', 'b', 'builder', 'owner'],
  ])
  assert.equal(new Set(reports.map(row => row.id)).size, reports.length)
  assert.deepEqual(track.mock.calls.map(c => c.arguments[0]), ['project_card_click', 'outbound_click', 'builder_view'])
  const navigate = async (next) => {
    callbacks.route({ path: next }, { path: path.pathname, matched: [{}] })
    path.pathname = next
    await nextTick()
    callbacks.visibilitychange()
  }
  for (const page of ['/admin/projects', '/manage', '/submission-result/private', '/login', '/pricing', '/refund-policy', '/privacy', '/terms', '/', '/directory', '/directory']) {
    await navigate(page)
  }
  assert.deepEqual(reports.filter(r => r.kind === 'page_view').map(r => r.resource), ['discover', 'privacy', 'terms', 'home', 'directory'])
})
