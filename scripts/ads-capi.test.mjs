import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { createTestDatabase, migrationFiles, applyTestMigrations } from './test-database.ts'
import { AttributionManager, adsConfig, AdsManager } from '../ads/client/index.ts'
import { parseAttribution, retention } from '../ads/shared/attribution.ts'
import { XCapi } from '../ads/server/providers/x-capi.ts'
import { authorization, credentials } from '../ads/server/providers/oauth.ts'
import { serverManager } from '../ads/server/manager.ts'
import { recordConversion, revokeAttribution } from '../server/services/ads.ts'
import { computeCreemWebhookSignature } from '../server/utils/zBilling/application/handle-webhook.ts'

const env = {
  APP_ENVIRONMENT: 'production', ADS_ENABLED: 'true', X_PIXEL_ENABLED: 'true', X_PIXEL_ID: 'demo',
  X_PIXEL_SIGN_UP_EVENT_ID: 'tw-demo-signup', X_PIXEL_SUBMIT_PRODUCT_EVENT_ID: 'tw-demo-submit',
  X_PIXEL_PURCHASE_EVENT_ID: 'tw-demo-paid', X_PIXEL_BEGIN_CHECKOUT_EVENT_ID: 'tw-demo-checkout',
  X_CAPI_ENABLED: 'true', NUXT_X_CONVERSION_API_ACCESS_TOKEN: 'test-token', CREEM_WEBHOOK_SECRET: 'local-only',
}
const config = adsConfig(env)
const url = new URL('https://example.org/?twclid=actual_click&utm_source=x&utm_term=dev&utm_campaign=launch&utm_content=blue&utm_medium=cpc')
const tick = () => new Promise(resolve => setImmediate(resolve))
const ok = (n = 1) => Response.json({ data: { conversions_processed: n } })
const receipt = () => ({ conversion_id: crypto.randomUUID(), conversion_time: new Date().toISOString() })

Object.assign(globalThis, {
  defineEventHandler: fn => fn,
  getRequestURL: () => url, getCookie: event => event.cookie,
  getQuery: () => ({}), getHeader: e => e.signature, readRawBody: e => e.body,
  setResponseHeader() {}, setResponseStatus(e, status) { e.status = status },
  useRuntimeConfig: () => ({ public: { ads: config, siteUrl: url.origin } }),
})
const hooks = registerHooks({
  resolve(name, context, resolve) {
    if (name === '@clerk/nuxt/server') return { url: 'data:text/javascript,export function clerkClient(e){return e.clerk}', shortCircuit: true }
    return resolve(name, context)
  },
})
const login = (await import('../server/api/auth/redirect-target.get.ts')).default
const webhook = (await import('../server/api/webhooks/creem.post.ts')).default
hooks.deregister()

function setup(t) {
  const db = createTestDatabase()
  t.after(() => { db.close(); delete globalThis.document; delete globalThis.window; delete globalThis.location })
  const tasks = [], requests = []
  const mockFetch = t.mock.method(globalThis, 'fetch', async (endpoint, options) => {
    requests.push({ endpoint, options, ...JSON.parse(options.body) })
    return ok()
  })
  globalThis.document = { cookie: '', referrer: '' }
  globalThis.location = url
  const manager = new AttributionManager()
  assert.equal(manager.capture(url.search, false), undefined)
  assert.equal(document.cookie, '')
  const source = manager.capture(url.search, true)
  assert.deepEqual(manager.capture('', true), source)
  assert.equal(source.utm_content, 'blue')
  assert.equal(source.utm_medium, 'cpc')
  assert.equal(source.utm_term, 'dev')
  assert.equal(source.utm_source, 'x')
  assert.equal(source.utm_campaign, 'launch')
  assert.equal(parseAttribution(JSON.stringify(source), Date.now() + retention + 1), undefined)
  const event = {
    context: { auth: () => ({ isAuthenticated: true, userId: 'privateUser' }), cloudflare: { env: { ...env, DB: db.binding } } },
    cookie: decodeURIComponent(document.cookie.split(';')[0].split('=')[1]),
    clerk: { users: { getUser: async id => ({ id, createdAt: Date.now() - 500, emailAddresses: [] }) } },
    waitUntil(task) { tasks.push(task) },
  }
  return { db, event, source, requests, mockFetch, flush: () => Promise.all(tasks.splice(0)) }
}

test('attribution migration leaves prior definitions unchanged', () => {
  const db = createTestDatabase(migrationFiles.slice(0, 4))
  try {
    const existing = () => db.sqlite.prepare("SELECT name,sql FROM sqlite_master WHERE tbl_name NOT LIKE 'ads_%' ORDER BY name").all()
    const before = existing()
    applyTestMigrations(db.sqlite, migrationFiles.slice(4, 5))
    assert.deepEqual(existing(), before)
    assert.equal(db.sqlite.prepare('SELECT count(*) n FROM ads_deliveries').get().n, 0)
  }
  finally { db.close() }
})

test('real login handler, new Clerk account and twclid → same X event/receipt in Pixel and CAPI, repeated sync suppressed', async (t) => {
  const { event, requests, flush } = setup(t)
  const first = await login(event)
  await flush()
  const repeat = await login(event)
  await flush()
  assert.ok(first.signup)
  assert.equal(repeat.signup, undefined)
  assert.equal(requests.length, 1)
  const sent = requests[0].conversions[0]
  assert.equal(requests[0].endpoint, 'https://ads-api.x.com/12/measurement/conversions/demo')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token')
  assert.deepEqual(sent, { ...first.signup, event_id: 'signup', identifiers: [{ twclid: 'actual_click' }] })
  assert.doesNotMatch(requests[0].options.body, /privateUser|utm_|email/)
  const pixel = []
  const twq = (...args) => pixel.push(args)
  twq.exe = twq
  globalThis.window = { twq }
  document.querySelector = () => ({})
  const ads = new AdsManager()
  ads.init({ ...config, consent: { advertising: true } })
  ads.track('sign_up', first.signup)
  ads.track('sign_up', first.signup)
  await tick()
  assert.deepEqual(pixel, [['config', 'demo'], ['event', 'tw-demo-' + sent.event_id, { conversion_id: sent.conversion_id }]])
})

test('duplicate submission is claimed once, no click skips CAPI, auth failure never rejects business result', async (t) => {
  const { event, flush, mockFetch, db } = setup(t)
  mockFetch.mock.mockImplementation(async () => new Response('private error', { status: 403 }))
  const item = receipt()
  recordConversion(event, 'submit_product', item)
  await flush()
  recordConversion(event, 'submit_product', item)
  await flush()
  assert.equal((await login(event)).to, '/')
  await flush()
  event.cookie = undefined
  recordConversion(event, 'submit_product', receipt())
  await flush()
  assert.equal(mockFetch.mock.callCount(), 2)
  assert.equal(db.sqlite.prepare("SELECT count(*) n FROM ads_deliveries WHERE state='rejected' AND attempts=1").get().n, 2)
})

test('verified checkout, replayed and distinct duplicate webhooks, and opt-out before payment', async (t) => {
  const { event, db, requests, flush, source } = setup(t)
  db.sqlite.exec(readFileSync(new URL('../database/catalog.sql', import.meta.url), 'utf8'))
  db.sqlite.exec("INSERT INTO users(id,clerk_user_id,created_at,updated_at,last_seen_at) VALUES('local','clerk',1,1,1)")
  const snapshot = JSON.stringify([{ entitlement_key: 'credits', entitlement_type: 'consumable', quantity: 5, grant_cadence: 'purchase', expiration_policy: 'fixed_duration', duration_days: 365 }])
  for (const order of ['order1', 'order2']) {
    db.sqlite.prepare(`INSERT INTO billing_orders
      (id,user_id,product_id,price_id,status,amount,currency,product_name_snapshot,price_code_snapshot,entitlement_snapshot,provider,provider_checkout_id,created_at,updated_at)
      VALUES (?,'local','product_credit_pack_5','price_credit_pack_5_usd','pending',499,'USD','5 Credits','credit_pack_5_usd',?,'creem',?,1,1)`).run(order, snapshot, 'ch_' + order)
    recordConversion(event, 'begin_checkout', { ...receipt(), conversion_id: 'checkout-' + order }, order)
    await flush()
    if (order === 'order2') await revokeAttribution(db.database, source.token)
    for (const suffix of ['a', 'a', 'b']) {
      const body = JSON.stringify({
        id: order + suffix, eventType: 'checkout.completed',
        object: { id: 'ch_' + order, request_id: order, status: 'completed', order: { id: 'ord_' + order, amount: 499, currency: 'USD', status: 'paid' } },
      })
      const delivery = { ...event, cookie: undefined, body, signature: await computeCreemWebhookSignature(body, env.CREEM_WEBHOOK_SECRET) }
      assert.deepEqual(await webhook({ ...delivery, signature: 'invalid' }), { ok: false })
      assert.deepEqual(await webhook(delivery), { ok: true })
      await flush()
    }
  }
  assert.equal(db.sqlite.prepare("SELECT count(*) n FROM billing_orders WHERE status='paid'").get().n, 2)
  assert.equal(db.sqlite.prepare('SELECT count(*) n FROM ads_order_links').get().n, 0)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].conversions[0].conversion_id, 'order1')
  assert.equal(requests[0].conversions[0].event_id, 'paid')
})

test('independent switches, expiry, revoked consent, batched temporary retry and partial success', async (t) => {
  assert.equal(serverManager(config, { ...env, NUXT_X_CONVERSION_API_ACCESS_TOKEN: '' }), undefined)
  assert.equal(serverManager(config, { ...env, X_CAPI_ENABLED: 'false' }), undefined)
  const independent = serverManager(adsConfig({ ...env, X_PIXEL_ENABLED: 'false', GA4_ENABLED: 'false' }), env)
  assert.deepEqual(independent.enabled, ['sign_up', 'submit_product', 'purchase'])
  const provider = new XCapi(config.xPixel, { mode: 'oauth2', token: 'fixture' })
  const fetch = t.mock.method(globalThis, 'fetch', async () => ok(2))
  fetch.mock.mockImplementationOnce(async () => new Response('', { status: 429 }))
  const batch = ['purchase', 'sign_up'].map(name => ({ ...receipt(), name, twclid: 'real-click' }))
  assert.equal((await provider.send(batch, async () => false)).status, 'revoked')
  assert.equal((await provider.send([{ ...batch[0], conversion_time: new Date(0).toISOString() }], async () => true)).status, 'expired')
  assert.equal((await provider.send(batch, async () => true)).status, 'sent')
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(fetch.mock.calls[0].arguments[1].body, fetch.mock.calls[1].arguments[1].body)
  fetch.mock.mockImplementation(async () => ok(1))
  assert.equal((await provider.send(batch, async () => true)).status, 'uncertain')
  assert.equal(fetch.mock.callCount(), 3)
})

test('legacy OAuth1 Worker signature matches independent Node HMAC over the normalized JSON request', async () => {
  const endpoint = 'https://ads-api.x.com/12/measurement/conversions/demo'
  const header = await authorization({ mode: 'oauth1', token: 'a b', key: 'key', secret: 's&', tokenSecret: 't!' }, endpoint)
  const fields = Object.fromEntries(header.slice(6).split(', ').map(pair => pair.replaceAll('"', '').split('=')))
  const signature = decodeURIComponent(fields.oauth_signature)
  delete fields.oauth_signature
  const parameters = Object.keys(fields).sort().map(k => k + '=' + fields[k]).join('&')
  const base = 'POST&' + encodeURIComponent(endpoint) + '&' + encodeURIComponent(parameters)
  assert.equal(signature, createHmac('sha1', 's%26&t%21').update(base).digest('base64'))
})

test('Cloudflare workerd can sign and send with Web APIs, with outbound traffic intercepted', async (t) => {
  const { createRequire } = await import('node:module')
  const { realpathSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const require = createRequire(realpathSync(new URL('../node_modules/wrangler/package.json', import.meta.url)))
  const { Miniflare } = await import(require.resolve('miniflare'))
  const { build } = require('esbuild')
  const bundle = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
      contents: `
        import { XCapi } from './ads/server/index.ts'
        export default {
          async fetch() {
            const provider = new XCapi({ pixelId: 'demo', events: { sign_up: 'tw-demo-signup' } },
              { mode: 'oauth1', token: 'fixture', tokenSecret: 'test', key: 'demo', secret: 'test' })
            return Response.json(await provider.send([{
              name: 'sign_up', conversion_id: crypto.randomUUID(), conversion_time: new Date().toISOString(), twclid: 'fixture',
            }], async () => true))
          }
        }`,
    },
    format: 'esm', platform: 'neutral', target: 'es2022', bundle: true, write: false,
  })
  let intercepted = false
  const worker = new Miniflare({
    cf: false,
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-28',
    outboundService: async request => {
      intercepted = request.headers.get('authorization')?.includes('oauth_signature=') && request.method === 'POST'
      return ok()
    },
  })
  t.after(() => worker.dispose())
  const result = await worker.dispatchFetch('https://isolated.test/')
  assert.deepEqual(await result.json(), { status: 'sent', attempts: 1, http: 200 })
  assert.equal(intercepted, true)
})

test('server and client event allowlists are independent and malformed payloads do not leave the Worker', async (t) => {
  const options = { ...env, GA4_EVENTS: 'page_view,login', X_PIXEL_EVENTS: 'submit_product', X_CAPI_EVENTS: 'begin_checkout' }
  const publicConfig = adsConfig(options)
  assert.deepEqual(publicConfig.routes.ga4, ['page_view', 'login'])
  assert.deepEqual(publicConfig.routes['x-pixel'], ['submit_product'])
  assert.deepEqual(serverManager(publicConfig, options).enabled, ['begin_checkout'])
  const provider = new XCapi(config.xPixel, { mode: 'oauth2', token: 'fixture' })
  const fetch = t.mock.method(globalThis, 'fetch', async () => ok())
  const rejected = await provider.send([{ name: 'purchase', ...receipt(), twclid: undefined }], async () => true)
  assert.equal(rejected.status, 'rejected')
  assert.equal(fetch.mock.callCount(), 0)
})

test('Nuxt token stays server-only, overrides legacy credentials and respects explicit disable', () => {
  const settings = { ...env, X_CAPI_ACCESS_TOKEN: 'legacy' }
  assert.deepEqual(credentials(settings), { mode: 'oauth2', token: 'test-token' })
  assert.equal(credentials({ ...settings, NUXT_X_CONVERSION_API_ACCESS_TOKEN: '' }), undefined)
  assert.equal(credentials({ X_CAPI_ACCESS_TOKEN: 'legacy' }).token, 'legacy')
  assert.doesNotMatch(JSON.stringify(adsConfig(settings)), /legacy|test-token|ACCESS_TOKEN/)
  assert.equal(adsConfig({ ADS_ENVIRONMENT: 'production' }).production, true)
  assert.equal(adsConfig({ ADS_ENVIRONMENT: 'production', APP_ENVIRONMENT: 'development' }).production, false)
})
