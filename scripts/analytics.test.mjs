import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sql } from 'drizzle-orm'
import { createTestDatabase } from './test-database.ts'
import { activitySummary, recordAction } from '../server/services/analytics.ts'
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
    watch, document: doc, location: path, Element: Target }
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
  assert.equal(reports.length, 1)
  doc.visibilityState = 'visible'
  callbacks.visibilitychange()
  callbacks.visibilitychange()
  click({ outbound: 'a', slug: 'a' })
  await visit('builder', 'owner')
  await visit('project', 'b')
  assert.deepEqual(reports.map(r => [r.kind, r.resource, r.source, r.via]), [
    ['project_card_click', 'a', 'discover', undefined], ['project_view', 'a', 'discover', undefined],
    ['outbound_click', 'a', 'project', undefined], ['builder_view', 'owner', 'project', 'a'],
    ['project_view', 'b', 'builder', 'owner'],
  ])
  assert.equal(new Set(reports.map(row => row.id)).size, reports.length)
  assert.deepEqual(track.mock.calls.map(c => c.arguments[0]), ['project_card_click', 'outbound_click', 'builder_view'])
})
