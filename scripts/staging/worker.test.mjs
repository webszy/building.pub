import assert from 'node:assert/strict'
import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(realpathSync('node_modules/wrangler/package.json'))
const { Miniflare } = require('miniflare')
const { build } = require('esbuild')
const config = JSON.parse(readFileSync('wrangler.staging.jsonc', 'utf8'))

test('staging protects assets, API and SSR while keeping private preview separate', async (t) => {
  assert.deepEqual(config.routes, [])
  assert.equal(config.assets.run_worker_first, true)
  assert.equal(config.preview_urls, false)
  // dispatchFetch preserves the simulated URL but sends Miniflare's loopback
  // Host. Present the original URL's Host to the unmodified staging entry.
  const { outputFiles } = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import worker from './${config.main}'
    export default {
      queue: worker.queue,
      fetch(request, env, ctx) {
        const headers = new Headers(request.headers)
        headers.set('host', new URL(request.url).host)
        return worker.fetch(new Request(request, { headers }), env, ctx)
      }
    }
  ` }, bundle: true, write: false, platform: 'neutral',
    target: 'es2022', format: 'esm', external: ['node:*', 'cloudflare:*'], logLevel: 'silent' })
  const origin = config.vars.APP_URL
  const password = crypto.randomUUID()
  const serviceKey = crypto.randomUUID()
  const mf = new Miniflare({
    host: '127.0.0.1', modules: true, script: outputFiles[0].text, compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags, d1Databases: { DB: 'isolated' }, d1Persist: false,
    queueProducers: { INTAKE_QUEUE: 'local-intake' },
    queueConsumers: { 'local-intake': { maxBatchSize: 1, maxRetries: 5 } },
    bindings: {
      ...config.vars, STAGING_BROWSER_PASSWORD: password, STAGING_MCP_KEY: serviceKey,
      NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_' + Buffer.from('qa.clerk.accounts.dev$').toString('base64'),
      NUXT_CLERK_SECRET_KEY: 'sk_test_only_local_placeholder',
    },
    serviceBindings: { ASSETS: req => new Response(req.headers.has('authorization') ? 'unexpected' : 'asset') },
    outboundService: () => new Response(null, { status: 403 }),
  })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const file of readdirSync('drizzle').filter(x => x.endsWith('.sql')).sort()) {
    for (const statement of readFileSync('drizzle/' + file, 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await db.prepare(statement).run()
    }
  }
  const human = { authorization: 'Basic ' + btoa('staging:' + password) }
  const client = { 'x-building-staging': serviceKey }
  async function read(path, status, headers = {}, method = 'GET', body) {
    const res = await mf.dispatchFetch(origin + path, { headers, method, body, redirect: 'manual' })
    assert.equal(res.status, status, path + ' returned ' + res.status)
    assert.match(res.headers.get('x-robots-tag'), /noindex/)
    const text = await res.text()
    assert.ok(!text.includes(password) && !text.includes(serviceKey))
    return text
  }
  for (const path of ['/', '/login', '/admin/projects', '/api/v1/submission-schema', '/favicon.svg', '/sitemap.xml?preview=1']) {
    assert.equal(await read(path, 401), '')
  }
  await read('/api/submissions/web', 401, {}, 'POST')
  await read('/api/v1/submissions/projects', 401, {}, 'POST')
  await read('/api/admin/analytics', 401, client)
  await read('/api/admin/analytics', 401, human)
  // The outer service key admits API requests only. The application needs no personal credential.
  const { data } = JSON.parse(await read('/api/v1/submissions/projects', 202, {
    ...client, 'content-type': 'application/json', 'idempotency-key': 'local-test', 'x-forwarded-host': 'other.example',
  }, 'POST', JSON.stringify({
    confirmed: true, batchId: 'local', projectUrl: 'https://staging.example', sourceUrl: 'https://staging.example',
    category: 'Design', stage: 'Building', name: 'Private staging draft',
  })))
  assert.equal(data.status, 'accepted')
  const result = new URL(data.url)
  assert.equal(result.origin, origin)
  assert.match(result.pathname, /^\/submission-result\/[a-f0-9-]{36}$/)
  await read(result.pathname, 401)
  await read(result.pathname, 401, client)
  const waiting = await read(result.pathname, 200, { ...human, accept: 'text/html', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' })
  assert.match(waiting, /Waiting for review/)
  assert.doesNotMatch(waiting, /Private staging draft/)
  const subscription = '/api' + result.pathname + '/email'
  const write = { 'content-type': 'application/json', origin, 'sec-fetch-site': 'same-origin' }
  const body = JSON.stringify({ email: 'reader@staging.example', confirmed: true })
  await read(subscription, 401, { ...client, ...write }, 'POST', body)
  await read(subscription, 403, { ...human, ...write, origin: 'https://other.example' }, 'POST', body)
  const ack = await read(subscription, 200, { ...human, ...write }, 'POST', body)
  assert.equal(JSON.parse(ack).success, true)
  assert.doesNotMatch(ack + await read(result.pathname, 200, human), /reader@|Private staging draft/)
  await read('/api/discover/activity', 403, human, 'POST')
  assert.equal(await read('/favicon.svg', 200, human), 'asset')
  assert.equal(JSON.parse(await read('/api/v1/submission-schema', 200, client)).success, true)
  assert.doesNotMatch(await read('/sitemap.xml', 200, human), /<loc>/)
  assert.ok((await read('/sitemap.xml?preview=1', 200, human)).includes('<loc>' + origin + '/directory</loc>'))
  const login = await read('/login', 200, human)
  for (const prop of ['signInUrl:"/login"', 'signInFallbackRedirectUrl:"/"', 'signUpFallbackRedirectUrl:"/"']) {
    assert.ok(login.includes(prop), 'Missing Clerk setting ' + prop)
  }
  const page = await read('/directory', 200, human)
  assert.ok(page.includes('rel="canonical" href="' + origin + '/directory"'))
  assert.match(page.split('</head>')[0], /name="robots" content="noindex/)
})
