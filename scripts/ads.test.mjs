import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { AdsManager, adsConfig } from '../ads/client/index.ts'
import {
  completedAuth, consentOpen, consentRecord, preferenceKey, preferences, restoreConsent,
  saveConsent, temporaryConsent, visibleProduct,
} from '../app/utils/site-ads.ts'
import { consentOptions, policyVersion, regionalDefaults } from '../shared/consent.ts'

const consent = { analytics: true, advertising: true }
const denied = { analytics: false, advertising: false }
const config = adsConfig({
  ADS_ENABLED: 'true', APP_ENVIRONMENT: 'production',
  GA4_ENABLED: 'true', GA4_MEASUREMENT_ID: 'G-TEST',
  X_PIXEL_ENABLED: 'true', X_PIXEL_ID: 'test',
  X_PIXEL_PAGE_VIEW_EVENT_ID: 'tw-test-page',
  X_PIXEL_PURCHASE_EVENT_ID: 'tw-test-purchase',
  X_PIXEL_SIGN_UP_EVENT_ID: 'tw-test-signup',
  X_PIXEL_VIEW_PRODUCT_EVENT_ID: 'tw-test-view',
})
const tick = () => new Promise(resolve => setImmediate(resolve))
const page = { path: '/directory?private=1#secret', title: 'Directory' }

function browser() {
  const scripts = [], storage = new Map()
  globalThis.window = {}
  globalThis.location = new URL('https://example.org/directory')
  globalThis.document = {
    createElement: () => new EventTarget(),
    querySelector: () => null,
    referrer: 'https://example.com/path',
    head: { append: script => scripts.push(script) },
  }
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  return { scripts, storage }
}

afterEach(() => {
  for (const name of ['window', 'location', 'document', 'localStorage']) delete globalThis[name]
})

test('SSR, including init before hydration, is safe', () => {
  const ads = new AdsManager()
  ads.init(config)
  ads.pageView(page)
  ads.track('submit_product')
  ads.setConsent(consent)
  assert.deepEqual(preferences.value, denied)
})

test('only explicitly reviewed Cloudflare countries can supply purpose-specific defaults', () => {
  const analytics = { analytics: true, advertising: false }
  const reviewed = new Map([['CA', analytics], ['XX', consent]])
  assert.deepEqual(regionalDefaults({ country: 'CA' }, reviewed), analytics)
  for (const country of [undefined, 'XX', 'T1', 'US', 'FR', 'ca', 'CA ', 123]) {
    assert.deepEqual(regionalDefaults({ country }, reviewed), denied)
  }
  assert.deepEqual(regionalDefaults({ country: 'CA' }), denied)
  assert.deepEqual(regionalDefaults(undefined), denied)
})

test('SSR sends only defaults and ignores country headers', async (t) => {
  const payload = {}
  globalThis.defineNuxtPlugin = fn => fn
  globalThis.useState = (key, init) => { payload[key] = init() }
  globalThis.useRequestEvent = () => ({ context: { cloudflare: { request: {
    cf: { country: 'HK', city: 'private' },
    get headers() { throw new Error('untrusted headers') },
  } } } })
  t.after(() => {
    delete globalThis.defineNuxtPlugin
    delete globalThis.useState
    delete globalThis.useRequestEvent
  })
  const plugin = (await import('../app/plugins/consent.server.ts')).default
  plugin()
  assert.deepEqual(payload, { 'consent-defaults': denied })
})

test('no decision, explicit rejection and independent grants survive region changes correctly', () => {
  const { storage } = browser()
  restoreConsent(config, consent)
  assert.equal(consentOpen.value, true)
  assert.equal(consentRecord.value, null)
  assert.deepEqual(preferences.value, consent)
  consentOpen.value = false
  assert.equal(storage.size, 0)
  for (const choice of [denied, { analytics: false, advertising: true }, { analytics: true, advertising: false }, consent]) {
    const start = Date.now()
    assert.equal(saveConsent(choice), true)
    const record = JSON.parse(storage.get(preferenceKey))
    assert.ok(record.savedAt >= start && record.savedAt <= Date.now())
    assert.deepEqual(record, { ...choice, savedAt: record.savedAt, policyVersion, scope: consentOptions(config).scope })
    restoreConsent(config, consent)
    assert.equal(consentOpen.value, false)
    assert.deepEqual(preferences.value, choice)
  }
})

test('stale, invalid and legacy decisions disable tracking until renewed, including provider changes', () => {
  const { storage } = browser()
  restoreConsent(config)
  saveConsent(consent)
  const record = JSON.parse(storage.get(preferenceKey))
  for (const raw of ['{', 'null', JSON.stringify(consent), ...[
    { policyVersion: policyVersion - 1 }, { savedAt: 0 }, { savedAt: Date.now() + 60000 },
    { advertising: 'true' }, { analytics: undefined },
  ].map(change => JSON.stringify({ ...record, ...change }))]) {
    storage.set(preferenceKey, raw)
    restoreConsent(config, consent)
    assert.deepEqual(preferences.value, denied)
    assert.equal(consentOpen.value, true)
  }
  restoreConsent({ enabled: false, production: false })
  saveConsent(consent)
  assert.deepEqual(preferences.value, { analytics: true, advertising: false })
  restoreConsent(config, consent)
  assert.deepEqual(preferences.value, denied)
  assert.equal(consentOpen.value, true)
})

test('storage failures never restore a stale grant or silently enable regional defaults', () => {
  const { storage } = browser()
  restoreConsent(config)
  saveConsent(consent)
  localStorage.setItem = () => { throw new Error('full') }
  assert.equal(saveConsent(denied), false)
  assert.equal(temporaryConsent.value, true)
  assert.equal(storage.has(preferenceKey), false)
  assert.deepEqual(preferences.value, denied)
  localStorage.getItem = () => { throw new Error('blocked') }
  restoreConsent(config, consent)
  assert.deepEqual(preferences.value, denied)
  assert.equal(consentOpen.value, true)
})

test('explicit public config, production guard, missing IDs, disabled platforms and no consent', () => {
  const { scripts, storage } = browser()
  assert.ok(!JSON.stringify(adsConfig({ SECRET_KEY: 'never-public' })).includes('never-public'))
  assert.equal(adsConfig({ APP_ENVIRONMENT: 'test' }).production, false)
  for (const options of [
    { enabled: false }, { production: false }, { consent: undefined },
    { ga4: { enabled: true, measurementId: '' }, xPixel: { enabled: true, pixelId: ' ' } },
    { ga4: { ...config.ga4, enabled: false }, xPixel: { ...config.xPixel, enabled: false } },
  ]) {
    const ads = new AdsManager()
    ads.init({ ...config, consent, ...options })
    ads.pageView(page)
    ads.track('purchase', { transaction_id: 'order' })
  }
  assert.equal(scripts.length, 0)
  assert.equal(storage.size, 0)
  assert.deepEqual(window, {})
})

test('real provider adapters with isolated SDK boundaries, async consent, SPA, mappings and revocation', async () => {
  const { scripts, storage } = browser()
  const ads = new AdsManager()
  ads.init(config)
  ads.init(config)
  ads.track('login', { method: 'ignored' })
  ads.setConsent({ analytics: true })
  ads.pageView(page)
  ads.pageView({ path: '/directory' })
  assert.equal(scripts.length, 1)
  assert.match(scripts[0].src, /gtag\/js\?id=G-TEST$/)
  ads.setConsent(consent)
  ads.pageView(page)
  assert.equal(scripts.length, 2)
  assert.ok(scripts.every(script => script.async))
  assert.match(scripts[1].src, /uwt\.js$/)
  const pixel = []
  window.twq.exe = function (...args) {
    assert.equal(this, window.twq)
    pixel.push(args)
  }
  ads.track('sign_up', { method: 'google', email: 'ignore' })
  ads.track('login', { method: 'clerk' })
  assert.equal(window.dataLayer.length, 0)
  assert.equal(pixel.length, 0)
  for (const script of scripts) script.dispatchEvent(new Event('load'))
  await tick()
  location.pathname = '/product/demo'
  ads.pageView({ path: location.pathname })
  ads.pageView({ path: location.pathname + '#hash' })
  ads.track('view_product', { item_id: 'demo' })
  ads.track('view_product', { item_id: 'demo' })
  ads.track('submit_product')
  ads.track('outbound_click', { item_id: 'demo' })
  ads.track('begin_checkout', { item_id: 'pack' })
  const purchase = { transaction_id: 'order', value: 9.99, currency: 'USD' }
  ads.track('purchase', purchase)
  ads.track('purchase', purchase)
  ads.track('project_card_click', { item_id: 'project-1' })
  ads.track('builder_view', { item_id: 'builder-1' })
  assert.equal(storage.size, 2)
  const commands = window.dataLayer.map(args => [...args])
  assert.equal(commands.filter(([cmd]) => cmd === 'config').length, 1)
  assert.equal(commands.find(([cmd]) => cmd === 'config')[2].send_page_view, false)
  const events = commands.filter(([cmd]) => cmd === 'event')
  assert.deepEqual(events.map(([, name]) => name), ['page_view', 'sign_up', 'login', 'page_view', 'view_item', 'submit_product', 'outbound_click', 'begin_checkout', 'purchase', 'project_card_click', 'builder_view'])
  assert.equal(events[0][2].page_location, 'https://example.org/directory')
  assert.equal(events[3][2].page_referrer, events[0][2].page_location)
  assert.deepEqual(events[4][2].items, [{ item_id: 'demo' }])
  assert.doesNotMatch(JSON.stringify(commands), /private|secret|ignore/)
  assert.deepEqual(pixel, [
    ['config', 'test'], ['event', 'tw-test-signup', {}], ['event', 'tw-test-page', {}],
    ['event', 'tw-test-view', { contents: [{ content_id: 'demo' }] }],
    ['event', 'tw-test-purchase', { conversion_id: 'order', value: 9.99, currency: 'USD' }],
  ])
  location.search = '?projectUrl=private'
  ads.track('sign_up', {})
  assert.equal(pixel.length, 5)
  ads.setConsent({ advertising: true })
  assert.equal(window['ga-disable-G-TEST'], true)
  assert.equal(storage.size, 1)
  ads.setConsent({})
  assert.equal(storage.size, 0)
  const before = window.dataLayer.length
  ads.track('purchase', purchase)
  assert.equal(window.dataLayer.length, before)
  assert.equal(pixel.length, 5)
})

function fake(name, purpose, overrides = {}) {
  return {
    name, enabled: true, purpose, init: async () => {}, setConsent() {},
    track: () => true, pageView: () => true, ...overrides,
  }
}

test('blocked script, throwing adapter and bounded queue do not interrupt the healthy adapter', async () => {
  browser()
  const events = []
  const ads = new AdsManager()
  ads.init({ ...config, consent }, [
    fake('broken', 'analytics', { init: async () => { throw Error('blocked') } }),
    fake('throws', 'advertising', { track() { throw Error('blocked') } }),
    fake('ok', 'analytics', { track(e) { events.push(e.params.item_id); return true } }),
  ])
  for (let i = 0; i < 60; i++) ads.track('outbound_click', { item_id: String(i) })
  await tick()
  assert.equal(events.length, 50)
  assert.equal(events[0], '10')
  ads.track('outbound_click', { item_id: 'last' })
  assert.equal(events.at(-1), 'last')
})

test('withdrawal discards pending work, regrant does not replay it, stored purchases survive reload', async () => {
  browser()
  let calls = 0
  const provider = fake('x', 'advertising', { track: () => { calls++; return true } })
  const ads = new AdsManager()
  ads.init({ ...config, consent: { advertising: true } }, [provider])
  ads.track('submit_product')
  ads.setConsent({})
  await tick()
  ads.setConsent(consent)
  assert.equal(calls, 0)
  ads.track('purchase', { transaction_id: 'confirmed' })
  const reload = new AdsManager()
  reload.init({ ...config, consent }, [provider])
  reload.track('purchase', { transaction_id: 'confirmed' })
  await tick()
  assert.equal(calls, 1)
})

test('Clerk completion must match the active session', () => {
  const client = {
    signUp: { status: 'complete', createdSessionId: 'new' },
    signIn: { status: 'complete', createdSessionId: 'returning' },
  }
  assert.equal(completedAuth('new', client), 'sign_up')
  assert.equal(completedAuth('returning', client), 'login')
  assert.equal(completedAuth('existing', client), undefined)
  client.signUp.status = 'missing_requirements'
  assert.equal(completedAuth('new', client), undefined)
})

test('Nuxt hydration, route reuse, page finish and late product data share a single visit in dry run', async (t) => {
  const { scripts, storage } = browser()
  const { nextTick, watch } = await import('vue')
  const hooks = {}
  const debug = t.mock.method(console, 'debug', () => {})
  const globals = {
    nextTick, watch,
    useState: () => ({ value: denied }),
    defineNuxtPlugin: fn => fn,
    useRouter: () => ({ afterEach: fn => { hooks.route = fn } }),
    useRuntimeConfig: () => ({ public: { siteUrl: 'https://production.example', ads: { ...config, debug: true } } }),
  }
  Object.assign(globalThis, globals)
  t.after(() => { for (const name in globals) delete globalThis[name] })
  window.addEventListener = (event, handler) => { hooks[event] = handler }
  restoreConsent(config)
  saveConsent({ analytics: true, advertising: false })
  const plugin = (await import('../app/plugins/analytics.client.ts')).default
  plugin({ hook: (key, fn) => { hooks[key] = fn } })
  hooks['page:finish']()
  hooks['app:mounted']()
  hooks['page:finish']()
  await tick()
  location.pathname = '/product/example'
  hooks.route({ path: location.pathname }, { path: '/directory' })
  await tick()
  visibleProduct.value = 'example'
  hooks['page:finish']()
  await tick()
  storage.set(preferenceKey, JSON.stringify({ ...consentRecord.value, ...denied }))
  hooks.storage({ key: preferenceKey })
  assert.deepEqual(preferences.value, denied)
  assert.equal(consentOpen.value, false)
  storage.clear()
  hooks.storage({ key: null })
  assert.equal(consentOpen.value, true)
  assert.deepEqual(preferences.value, denied)
  location.pathname = '/submit'
  hooks['page:finish']()
  await tick()
  const dry = debug.mock.calls.map(call => call.arguments).filter(args => args[2] === 'dry run')
  assert.deepEqual(dry.map(args => args[3].name), ['page_view', 'page_view', 'view_product'])
  assert.equal(scripts.length, 0)
})

test('X-only mode gates SDK requests by consent, mapping and safe URL, then handles a network error', async () => {
  const { scripts, storage } = browser()
  // Separate module instance models a new document without a cached script.
  const { loadScript } = await import('../ads/client/providers/script.ts?network-test')
  const { xPixel } = await import('../ads/client/providers/x-pixel.ts')
  const adapter = xPixel(config.xPixel)
  adapter.init = () => loadScript('https://static.ads-twitter.com/uwt.js', 'script[src*=uwt]', () => false)
  const ads = new AdsManager()
  ads.init(config, [adapter])
  ads.pageView(page)
  ads.setConsent({ advertising: true })
  ads.track('login', {})
  location.search = '?projectUrl=private'
  ads.pageView(page)
  location.search = ''
  document.referrer = 'https://example.org/login?code=private'
  ads.pageView(page)
  assert.equal(scripts.length, 0)
  document.referrer = ''
  ads.pageView(page)
  assert.equal(scripts.length, 1)
  scripts[0].dispatchEvent(new Event('error'))
  await tick()
  ads.track('purchase', { transaction_id: 'blocked' })
  assert.equal(scripts.length, 1)
  assert.equal(storage.size, 0)
})
