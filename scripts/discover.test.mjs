import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyTestMigrations, createTestDatabase, migrationFiles } from './test-database.ts'
import { rankDiscover } from '../server/services/discover-ranking.ts'
import { automatedTraffic, discover, recordImpressions } from '../server/services/discover.ts'
import { getPublishedProjectBySlug, listPublishedProjects } from '../server/services/projects.ts'
import { getPublishedBuilderBySlug } from '../server/services/builders.ts'
import { listDirectoryProducts } from '../server/services/directory-products.ts'
import { sitemapEntries } from '../server/services/sitemap.ts'
import { builderGraph, projectGraph } from '../shared/geo.ts'

const seed = 'demo14'
const ids = rows => rows.map(row => row.id)
const candidates = [...'ABCDEF'].map((id, i) => ({ id, builderId: null, published: 6 - i, impressions: 'AFBEDC'.indexOf(id) }))
test('overlapping queues advance on selection only', () => {
  assert.deepEqual(ids(rankDiscover(candidates, seed, 4, 2)), [...'AFBE'])
  const trace = rankDiscover(candidates.map(row => ({ ...row, builderId: 'studio' })), seed, 6, 2)
  assert.deepEqual(trace.map(row => [row.id, row.source, row.relaxed]), [
    ['A', 'A', false], ['F', 'B', false], ['B', 'A', true], ['E', 'B', true], ['C', 'A', true], ['D', 'B', true],
  ])
  console.log('demo14', JSON.stringify(trace))
})
test('stable cold start, independent unsigned projects and diversity before relaxing', () => {
  const cold = candidates.map(row => ({ ...row, impressions: 0 }))
  const first = rankDiscover(cold, seed, 18, 2)
  assert.deepEqual(first, rankDiscover([...cold].reverse(), seed, 18, 2))
  assert.notDeepEqual(ids(first), ids(cold))
  assert.notDeepEqual(first, rankDiscover(cold, 'another', 18, 2))
  assert.ok(first.every(row => !row.relaxed))
  const mixed = cold.map((row, i) => ({ ...row, builderId: i < 4 ? 'x' : 'y' }))
  const picks = rankDiscover(mixed, seed, 4, 2)
  assert.equal(picks.filter(pick => 'ABCD'.includes(pick.id)).length, 2)
  assert.ok(picks.every(row => !row.relaxed))
  const tied = cold.map(row => ({ ...row, published: 1 }))
  assert.deepEqual(rankDiscover(tied, seed, 6, 2), rankDiscover([...tied].reverse(), seed, 6, 2))
})

function setup(t, size) {
  const { sqlite, database, binding, close } = createTestDatabase()
  t.after(close)
  const add = sqlite.prepare(`insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values(?,?,?,?,?,'Design','Building',?,1,1)`)
  for (let i = 1; i <= size; i++) {
    const id = 'p' + i
    const url = 'https://' + id + '.example/'
    add.run(id, id, id, url, url, i)
  }
  const page = options => discover(database, { seed, ...options })
  const report = (ids, session = crypto.randomUUID()) => recordImpressions(database, { session, ids, analytics: true }, 'fixture')
  const count = () => sqlite.prepare('select count(*) n from discover_impressions').get().n
  return { sqlite, database, binding, page, report, count }
}

test('empty and small catalogs, public filters and verified unclaimed credits', async (t) => {
  assert.deepEqual((await setup(t, 0).page()).projects, [])
  const { page, sqlite, database } = setup(t, 7)
  sqlite.exec(`update projects set published_at=null where id='p6';
    update projects set published_at=unixepoch()+9999 where id='p7';
    update projects set is_open_source=1,updated_at=unixepoch() where id='p1';
    insert into builders(type,id,slug,name,published_at,created_at) values ('Team','b','one','One',1,1),('Team','c','two','Two',null,2);
    insert into project_builders(project_id,builder_id,verified_at) values ('p1','b',1),('p2','c',1),('p3','b',null);
    insert into submissions(id,url,normalized_url,status,submitted_at,name) values ('edit','https://p1.example/','https://p1.example/','pending',1,'Pending title');`)
  const all = await page({ home: '1' })
  assert.equal(all.projects.length, 5)
  assert.equal(all.hasMore, false)
  assert.equal(all.projects[0].id, 'p5')
  assert.equal(all.highlights.builders.length, 1)
  assert.equal(all.projects.filter(p => p.builder).length, 1)
  const one = (await page({ category: 'Open Source' })).projects[0]
  assert.equal(one.builder.slug, 'one')
  assert.equal(one.name, 'p1')
  assert.equal(one.claimStatus, 'unclaimed')
  assert.equal((await page({ stage: 'Launched' })).projects.length, 0)
  assert.equal((await page({ category: 'Design', exclude: 'p1,p4' })).projects.length, 3)
  assert.deepEqual(ids((await listPublishedProjects(database, { sort: 'published', page: 1, pageSize: 12 })).projects), ['p5', 'p4', 'p3', 'p2', 'p1'])
})

test('Spotlight rotates once per UTC day across all builders and favors low exposure for other slots', async (t) => {
  const { sqlite, binding, page, report } = setup(t, 18)
  const add = sqlite.prepare("insert into builders(type,id,slug,name,published_at,created_at) values('Team',?,?,?,1,1)")
  const link = sqlite.prepare('insert into project_builders(project_id,builder_id,verified_at) values(?,?,1)')
  for (let i = 1; i <= 8; i++) {
    const id = 'b' + i
    add.run(id, id, id)
    link.run('p' + i, id)
  }
  for (let i = 9; i <= 18; i++) link.run('p' + i, 'b8')
  await report(['p7', 'p10'])
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-02-12T23:59:59.999Z') })
  const feature = async (options = {}) => (await page({ home: '1', ...options })).highlights.builders
  const rotation = []
  const reads = t.mock.method(binding, 'prepare')
  for (let i = 0; i < 8; i++) {
    reads.mock.resetCalls()
    const authors = await feature()
    assert.equal(reads.mock.callCount(), 5) // candidates, three exposure reads, all details
    assert.equal(new Set(ids(authors)).size, 6)
    assert.ok(authors.slice(1).every(author => !['b7', 'b8'].includes(author.id)))
    rotation.push(authors[0].id)
    t.mock.timers.tick(1)
    if (i === 0) await report(['p7', 'p10'])
    const next = await feature({ tab: 'new', size: '9', seed: 'another' })
    assert.notEqual(next[0].id, authors[0].id)
    t.mock.timers.tick(86400000 - 1)
    assert.equal((await feature())[0].id, next[0].id)
  }
  assert.equal(new Set(rotation).size, 8)
  assert.equal((await feature())[0].id, rotation[0])
})

test('home includes only public verified portfolios, independent of filters, with bounded related works', async (t) => {
  const { page, sqlite } = setup(t, 10)
  sqlite.exec(`
    insert into builders(type,id,slug,name,bio,published_at,created_at) values
      ('Team','b','studio','Studio','We design things.',1,1), ('Person','private','private','Private','No consent',1,1),
      ('Team','draft','draft','Draft','Hidden',null,1);
    insert into project_builders(project_id,builder_id,verified_at) values
      ('p1','b',1),('p2','b',1),('p3','b',1),('p4','b',1),('p5','b',1),('p6','b',1),
      ('p7','b',null),('p8','b',unixepoch()+300),('p9','private',1),('p10','draft',1);
    update projects set preview_image_url='https://p1.example/cover.jpg', tagline='Covered' where id='p1';
    update projects set category='Web Apps', is_open_source=1 where id='p2';
    update projects set published_at=null where id='p5';
    update projects set published_at=unixepoch()+300 where id='p6';
  `)
  const all = await page({ home: '1', tab: 'new' })
  assert.equal(all.highlights.builders.length, 1)
  const [profile] = all.highlights.builders
  assert.equal(profile.bio, 'We design things.')
  assert.equal(profile.projectCount, 4)
  assert.deepEqual(profile.tool, {
    id: 'p1', name: 'p1', slug: 'p1', logo: null, coverUrl: 'https://p1.example/cover.jpg', tagline: 'Covered', category: 'Design',
  })
  assert.deepEqual(ids(profile.others), ['p4', 'p3'])
  assert.equal(all.projects.filter(project => project.builder).length, 4)
  for (const category of ['Web Apps', 'Open Source']) {
    const filtered = await page({ category, home: '1', stage: 'Building', tab: 'new' })
    assert.deepEqual(ids(filtered.projects), ['p2'])
    assert.equal(filtered.projects[0].builder.projectCount, 4)
    assert.deepEqual(filtered.highlights, all.highlights)
  }
  const hidden = await page({ home: '1', exclude: 'p1,p3' })
  const [withoutCover] = hidden.highlights.builders
  assert.equal(withoutCover.tool.id, 'p4')
  assert.deepEqual(ids(withoutCover.others), ['p2'])
  assert.equal(withoutCover.projectCount, 4)
  assert.equal((await page({ home: '1', exclude: 'p1,p2,p3,p4' })).highlights.builders.length, 0)
})

test('40 eligible, changing exposure mid-list, withdrawal and hidden IDs', async (t) => {
  const { page, report, sqlite } = setup(t, 40)
  const a = await page()
  await report(ids(a.projects))
  const b = await page({ exclude: ids(a.projects).join(',') })
  const exclude = ids([...a.projects, ...b.projects]).join(',')
  const c = await page({ exclude })
  const unique = new Set(ids([...a.projects, ...b.projects, ...c.projects]))
  const sizes = [a, b, c].map(part => part.projects.length)
  console.log('pages', sizes, 'unique', unique.size)
  assert.deepEqual(sizes, [18, 18, 4])
  assert.equal(unique.size, 40)
  assert.deepEqual([a.hasMore, b.hasMore, c.hasMore], [true, true, false])
  sqlite.prepare('update projects set published_at=null where id=?').run(c.projects[0].id)
  const next = await page({ exclude: exclude + ',' + c.projects[1].id })
  assert.deepEqual(ids(next.projects).sort(), ids(c.projects.slice(2)).sort())
  assert.equal((await page({ exclude })).projects.length, 3)
})

test('one impression per session, eligible only, seven-day cutoff and expiry', async (t) => {
  const { report, count, sqlite, page } = setup(t, 6)
  sqlite.exec("update projects set published_at=null where id='p6'")
  const session = crypto.randomUUID()
  const values = [count()]
  for (const key of [session, session, crypto.randomUUID()]) {
    await report(['p1', 'p1', 'p6', 'unknown'], key)
    values.push(count())
  }
  assert.deepEqual(values, [0, 1, 1, 2])
  console.log('impressions', values)
  const stored = sqlite.prepare('select session_hash, seen_at, unixepoch() now from discover_impressions').get()
  assert.equal(stored.session_hash.length, 64)
  assert.ok(Math.abs(stored.seen_at - stored.now) <= 2)
  await report(['p2', 'p3', 'p4', 'p5'])
  sqlite.exec("update discover_impressions set seen_at=unixepoch()-604801 where project_id='p1'")
  assert.deepEqual(ids((await page({ size: '2' })).projects), ['p5', 'p1'])
  sqlite.exec("update discover_impressions set seen_at=unixepoch()-2592001 where project_id='p1'")
  await report(['p5'])
  assert.equal(count(), 5)
  sqlite.exec("delete from projects where id='p5'")
  assert.equal(count(), 3)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('bounded inputs, no forged counts, bot filtering and isolated rate limit', async (t) => {
  const { database, page, report, count } = setup(t, 2)
  for (const invalid of [{ size: '19' }, { size: '0' }, { category: 'other' }, { stage: 'unknown' }, { tab: 'bot' },
    { seed: '' }, { exclude: 'x,,a' }, { exclude: Array(201).fill('a').join(',') }]) {
    await assert.rejects(page(invalid), { code: 'INVALID_QUERY' })
  }
  for (const extra of [{ count: 100 }, { seenAt: 1 }, { analytics: false }, { ids: ['..'] }, { ids: Array(19).fill('p1') }, { session: 'user' }]) {
    await assert.rejects(recordImpressions(database, { ids: ['p1'], session: crypto.randomUUID(), analytics: true, ...extra }, 'fixture'), { code: 'INVALID_BODY' })
  }
  assert.equal(count(), 0)
  assert.ok(['', 'Googlebot', 'HeadlessChrome', 'Playwright', 'curl', 'test'].every(automatedTraffic))
  const key = crypto.randomUUID()
  for (let i = 0; i < 60; i++) await report(['p2'], key)
  await assert.rejects(report(['p1']), { code: 'RATE_LIMITED' })
  assert.equal(count(), 1)
})
test('statistics outage can degrade, public catalog failure cannot', async (t) => {
  const { page, sqlite } = setup(t, 5)
  const expected = await page()
  sqlite.exec('drop table discover_impressions')
  assert.deepEqual(await page(), expected)
  sqlite.exec('alter table projects rename to unavailable')
  await assert.rejects(page())
})

test('visibility timer requires one uninterrupted foreground second and stops on disposal', async (t) => {
  const { observeImpression } = await import('../app/utils/discover-visibility.ts')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  let observer
  globalThis.document = doc
  globalThis.IntersectionObserver = class {
    constructor(callback, options) {
      assert.equal(options.threshold, 0.5)
      this.callback = callback
      observer = this
    }
    observe() {}
    disconnect() {}
    ratio(value) { this.callback([{ isIntersecting: value > 0, intersectionRatio: value }], this) }
  }
  t.after(() => { delete globalThis.document; delete globalThis.IntersectionObserver })
  let seen = 0
  const observe = () => observeImpression({ isConnected: true }, () => seen++)
  const tick = ms => t.mock.timers.tick(ms)
  observe()
  observer.ratio(0.49)
  tick(1500)
  observer.ratio(0.99)
  tick(950)
  observer.ratio(0.49)
  tick(1500)
  observer.ratio(0.5)
  tick(800)
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  tick(2000)
  doc.visibilityState = 'visible'
  doc.dispatchEvent(new Event('visibilitychange'))
  observer.ratio(0.5)
  tick(999)
  assert.equal(seen, 0)
  tick(1)
  assert.equal(seen, 1)
  observer.ratio(1)
  tick(1001)
  const stop = observe()
  observer.ratio(1)
  tick(900)
  stop()
  tick(1001)
  assert.equal(seen, 1)
})

test('opt-in, batching, reload deduplication, expiry, withdrawal and automation guard', async (t) => {
  const { watch, effectScope } = await import('vue')
  const { preferences } = await import('../app/utils/site-ads.ts')
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  const storage = new Map()
  const sent = []
  const scope = effectScope()
  const original = globalThis.$fetch
  Object.assign(globalThis, {
    defineNuxtPlugin: fn => fn, watch,
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    $fetch: async (path, { body }) => { assert.equal(path, '/api/discover/impressions'); sent.push(body) },
  })
  t.after(() => {
    scope.stop()
    globalThis.$fetch = original
    delete globalThis.defineNuxtPlugin
    delete globalThis.sessionStorage
    delete globalThis.watch
    delete navigator.webdriver
  })
  const plugin = (await import('../app/plugins/discover.client.ts')).default
  const mount = () => scope.run(plugin).provide.discoverSeen
  const seen = mount()
  const tick = () => t.mock.timers.tick(301)
  seen('p1')
  tick()
  assert.equal(storage.size, 0)
  preferences.value = { analytics: true, advertising: false }
  navigator.webdriver = true
  seen('p1')
  tick()
  assert.equal(sent.length, 0)
  navigator.webdriver = false
  seen('p1')
  seen('p1')
  seen('p2')
  assert.equal(sent.length, 0)
  tick()
  assert.deepEqual(sent[0].ids, ['p1', 'p2'])
  const reload = mount()
  reload('p1')
  tick()
  assert.equal(sent.length, 1)
  t.mock.timers.tick(30 * 60000)
  reload('p1')
  tick()
  assert.equal(sent.length, 2)
  assert.notEqual(sent[0].session, sent[1].session)
  reload('p3')
  preferences.value = { analytics: false, advertising: false }
  tick()
  assert.equal(storage.size, 0)
  assert.equal(sent.length, 2)
})

test('restoring a listing preserves its initial date, ordering and latest real update', async (t) => {
  const { page, database, sqlite } = setup(t, 2)
  sqlite.exec(`
    insert into builders(type,id,slug,name,created_at) values('Team','b','studio','Studio',1);
    insert into project_builders(project_id,builder_id,verified_at) values('p1','b',3);
    update builders set published_at=3;
    update projects set published_at=null where id='p1';
    update builders set published_at=null;
    update projects set published_at=unixepoch()-5,updated_at=unixepoch()-5 where id='p1';
    update builders set published_at=unixepoch()-4,updated_at=unixepoch()-4;
    update projects set published_at=null where id='p1';
    update projects set published_at=unixepoch()-1,updated_at=unixepoch()-1 where id='p1';
  `)
  const dto = await getPublishedProjectBySlug(database, 'p1')
  const author = await getPublishedBuilderBySlug(database, 'studio')
  const entries = await sitemapEntries(database)
  for (const [row, graph, initial, path] of [
    [dto, projectGraph(dto), 1, '/product/p1'], [author, builderGraph(author), 3, '/builder/studio'],
  ]) {
    assert.equal(row.publishedAt, new Date(initial * 1000).toISOString())
    assert.equal(graph['@graph'][0].datePublished, row.publishedAt)
    assert.equal(graph['@graph'][0].dateModified, row.updatedAt)
    assert.equal(entries.find(entry => entry.path === path).changed.toISOString(), row.updatedAt)
    assert.ok(row.publishedAt < row.updatedAt)
  }
  assert.equal(author.projects[0].publishedAt, dto.publishedAt)
  const works = await listPublishedProjects(database, { sort: 'published', page: 1, pageSize: 12 })
  assert.deepEqual(ids(works.projects), ['p2', 'p1'])
  assert.equal(works.catalog.launchesThisWeek, 0)
  const legacy = await listDirectoryProducts(database)
  assert.equal(legacy.products[1].addedAt, dto.publishedAt)
  const fresh = await page({ tab: 'new', home: '1' })
  assert.deepEqual(ids(fresh.projects), ['p2', 'p1'])
  assert.deepEqual(ids(fresh.highlights.recent), ['p2', 'p1'])
  assert.equal(fresh.highlights.recent[1].date, dto.publishedAt.slice(0, 10))
})

test('0013 upgrade only backfills verifiable first dates and keeps unknown dates out of recent highlights', async (t) => {
  const split = migrationFiles.findIndex(file => file.startsWith('0014_'))
  assert.ok(split > 0)
  const { sqlite, database, close } = createTestDatabase(migrationFiles.slice(0, split))
  t.after(close)
  sqlite.exec(`
    insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at) values
      ('p1','p1','One','https://one.example','https://one.example/','Design','Building',77,1,77),
      ('p2','p2','Two','https://two.example','https://two.example/','Design','Building',66,2,66),
      ('p3','p3','Three','https://three.example','https://three.example/','Design','Building',33,3,33);
    insert into submissions(id,url,normalized_url,status,submitted_at,reviewed_at,project_id)
      values('first','https://one.example','https://one.example/','approved',1,1,'p1'),
        ('alias','https://alias.example','https://alias.example/','approved',1,42,'p2');
    insert into builders(type,id,slug,name,created_at,published_at) values('Team','b','studio','Studio',1,88);
    insert into project_builders(project_id,builder_id,verified_at) values('p1','b',33);
    insert into publication_changes(id,kind,target,operation,status,author,reviewed) values
      ('a','project','p1','restore','approved','admin',77),
      ('b','project','p2','restore','approved','admin',66),
      ('c','builder','b','restore','approved','admin',88);
  `)
  applyTestMigrations(sqlite, migrationFiles.slice(split))
  sqlite.exec('update builders set published_at=null; update builders set published_at=99')
  const author = await getPublishedBuilderBySlug(database, 'studio')
  assert.equal(author.projects[0].publishedAt, new Date(1000).toISOString())
  assert.equal(author.publishedAt, null)
  assert.equal('datePublished' in builderGraph(author)['@graph'][0], false)
  const missing = await getPublishedProjectBySlug(database, 'p2')
  assert.equal(missing.publishedAt, null)
  assert.equal('datePublished' in projectGraph(missing)['@graph'][0], false)
  assert.equal((await getPublishedProjectBySlug(database, 'p3')).publishedAt, new Date(33000).toISOString())
  const result = await discover(database, { seed, home: '1', tab: 'new' })
  assert.deepEqual(ids(result.projects), ['p3', 'p1', 'p2'])
  assert.deepEqual(ids(result.highlights.recent), ['p3', 'p1'])
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal(sqlite.prepare('pragma quick_check').get().quick_check, 'ok')
})

test('an open feed rechecks all cached pages on return and foreground, including highlights and retry', async (t) => {
  const { ref, computed, watch, effectScope } = await import('vue')
  const { registerHooks } = await import('node:module')
  const hook = registerHooks({
    resolve(id, context, next) {
      if (id === '@clerk/nuxt/composables') return { shortCircuit: true, url: 'data:text/javascript,export function useAuth(){throw Error()}' }
      return next(id, context)
    },
  })
  const { useDiscoverFeed } = await import('../app/composables/useDiscoverFeed.ts').finally(() => hook.deregister())
  const { sqlite, page } = setup(t, 26)
  const state = new Map()
  const route = { query: {} }
  const scroll = { scrollTop: 0, scrollTo({ top }) { this.scrollTop = top } }
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  let mount, leave, unmount, requests = 0, failure = false
  const env = {
    window: new EventTarget(), document: doc,
    ref, watch, computed, useRoute: () => route, useToast: () => ({ add() {} }), useNuxtApp: () => ({ isHydrating: false }),
    onBeforeRouteLeave: fn => { leave = fn }, onBeforeUnmount: fn => { unmount = fn },
    onMounted: fn => { mount = fn }, onServerPrefetch() {}, requestAnimationFrame: fn => fn(),
    useState(key, init) {
      if (!state.has(key)) state.set(key, ref(init()))
      return state.get(key)
    },
    useRequestFetch: () => async (path, { query }) => {
      assert.equal(path, '/api/discover')
      requests++
      if (failure) throw new Error('offline')
      return { success: true, data: await page(query) }
    },
  }
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  Object.assign(globalThis, env)
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key])
      else delete globalThis[key]
    }
  })
  const open = (home = false) => {
    const scope = effectScope()
    const feed = scope.run(() => useDiscoverFeed(home))
    feed.page.value = { closest: () => scroll }
    mount()
    return { ...feed, close() { leave(); unmount(); scope.stop() } }
  }
  const settle = () => new Promise(resolve => setImmediate(resolve))
  const first = open()
  await settle()
  await first.loadMore()
  assert.equal(first.projects.value.length, 26)
  first.hide('p2')
  scroll.scrollTop = 210
  first.close()
  scroll.scrollTop = 0
  const removed = first.projects.value.at(-1).id
  sqlite.prepare('update projects set published_at=null where id in (?,?)').run('p26', removed)
  const returned = open()
  await settle()
  assert.equal(scroll.scrollTop, 210)
  assert.equal(returned.projects.value.length, 23)
  assert.equal(requests, 4)
  assert.equal(returned.projects.value.some(row => ['p26', removed, 'p2'].includes(row.id)), false)
  failure = true
  doc.dispatchEvent(new Event('visibilitychange'))
  await settle()
  assert.equal(returned.error.value, true)
  assert.deepEqual(returned.projects.value, [])
  failure = false
  await returned.loadMore()
  assert.equal(returned.error.value, false)
  assert.equal(returned.projects.value.length, 18)
  returned.close()

  sqlite.exec(`
    insert into builders(type,id,slug,name,published_at,created_at) values ('Team','b','studio','Studio',1,1);
    insert into project_builders(project_id,builder_id,verified_at)
      select id, 'b', 1 from projects where published_at is not null order by published_at desc limit 2;
    update projects set category='Web Apps' where id in (select project_id from project_builders);
  `)
  const home = open(true)
  await settle()
  const works = home.projects.value
  assert.equal(works.length, 9)
  assert.equal(home.hasMore.value, false)
  assert.equal(home.tab.value, 'new')
  assert.equal(home.homeBuilders.value[0].tool.id, works[0].id)
  home.hide(works[0].id)
  assert.equal(home.homeBuilders.value[0].tool.id, works[1].id)
  assert.deepEqual(home.homeBuilders.value[0].others, [])
  const initialRequests = requests
  home.filters.value = { category: 'Design', stage: '' }
  await settle()
  assert.equal(requests, initialRequests + 1)
  assert.ok(home.projects.value.every(row => row.category === 'Design'))
  assert.equal(home.homeBuilders.value[0].tool.id, works[1].id)
  failure = true
  doc.dispatchEvent(new Event('visibilitychange'))
  await settle()
  assert.equal(home.error.value, true)
  assert.deepEqual(home.homeBuilders.value, [])
  failure = false
  await home.loadMore()
  assert.equal(home.homeBuilders.value.length, 1)
  home.close()
  sqlite.exec('update builders set published_at=null')
  const homeAgain = open(true)
  await settle()
  assert.deepEqual(homeAgain.homeBuilders.value, [])
  homeAgain.close()
  route.query = { tab: 'new', category: 'Web Apps' }
  const viewAll = open()
  await settle()
  assert.equal(viewAll.tab.value, 'new')
  assert.deepEqual(ids(viewAll.projects.value), [works[1].id])
  viewAll.close()

  const before = requests
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(requests, before)
})
