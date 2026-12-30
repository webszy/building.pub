import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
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
    const PUBLICATION_EMAIL = { send: async () => ({ messageId: crypto.randomUUID() }) }
    export default {
      queue: (batch, env, ctx) => worker.queue(batch, { ...env, PUBLICATION_EMAIL }, ctx),
      scheduled: worker.scheduled,
      fetch(request, env, ctx) {
        const headers = new Headers(request.headers)
        headers.set('host', new URL(request.url).host)
        return worker.fetch(new Request(request, { headers }), { ...env, PUBLICATION_EMAIL }, ctx)
      }
    }
  ` }, bundle: true, write: false, platform: 'neutral',
    target: 'es2022', format: 'esm', external: ['node:*', 'cloudflare:*'], logLevel: 'silent' })
  const origin = config.vars.APP_URL
  const password = crypto.randomUUID()
  const serviceKey = crypto.randomUUID()
  const webhookKey = randomBytes(32)
  const mf = new Miniflare({
    cf: false,
    host: '127.0.0.1', modules: true, script: outputFiles[0].text, compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags, d1Databases: { DB: 'isolated' }, d1Persist: false,
    queueProducers: { INTAKE_QUEUE: 'local-intake' },
    queueConsumers: { 'local-intake': { maxBatchSize: 1, maxRetries: 5 } },
    bindings: {
      PUBLICATION_EMAIL_ENABLED: 'true', PUBLICATION_EMAIL_FROM: 'test@fixture.example',
      CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_' + webhookKey.toString('base64'),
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
    assert.match(res.headers.get('cache-control'), /no-store/)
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
  const json = { 'content-type': 'application/json' }
  await read('/api/mcp', 401, json, 'POST', '{}')
  await read('/api/mcp', 401, client)
  for (const route of ['/api/mcp/', '/api/mcp?test=1', '/api/webhooks/clerk/', '/api/webhooks/clerk?test=1',
    '/api/webhooks/creem', '/api/admin/claims', '/api/manage']) {
    await read(route, 401, client, 'POST', '{}')
  }
  const rpc = { jsonrpc: '2.0', method: 'initialize', id: 1, params: {
    protocolVersion: '2025-11-25', clientInfo: { name: 'fixture', version: '1' }, capabilities: {},
  } }
  const hello = JSON.parse(await read('/api/mcp', 200, { ...client, ...json,
    accept: 'application/json, text/event-stream' }, 'POST', JSON.stringify(rpc)))
  assert.equal(hello.result.protocolVersion, rpc.params.protocolVersion)
  await read('/api/webhooks/clerk', 401)
  await read('/api/webhooks/clerk', 400, json, 'POST', '{}')
  const payload = JSON.stringify({ type: 'user.deleted', object: 'event', data: { id: 'fixture-subject', deleted: true } })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const id = 'msg_' + crypto.randomUUID()
  const signature = createHmac('sha256', webhookKey).update([id, timestamp, payload].join('.')).digest('base64')
  const signed = { ...json, 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature }
  await read('/api/webhooks/clerk', 400, signed, 'POST', payload + ' ')
  await read('/api/webhooks/clerk', 200, signed, 'POST', payload)
  assert.equal(await db.prepare('select count(*) as n from users where disabled_at is not null').first('n'), 1)
  // The outer service key admits API requests only. The application needs no personal credential.
  const { data } = JSON.parse(await read('/api/v1/submissions/projects', 202, {
    ...client, 'content-type': 'application/json', 'idempotency-key': 'local-test', 'x-forwarded-host': 'other.example',
  }, 'POST', JSON.stringify({
    confirmed: true, adultTermsAccepted: true, batchId: 'local', projectUrl: 'https://staging.example', sourceUrl: 'https://staging.example',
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
  const consent = '/api/submission-result/consent'
  await read(consent, 401)
  await read(consent, 401, { ...client, ...write }, 'POST', '{}')
  // Same-origin fetch retains the staging browser challenge. Neither a
  // service key nor a browser password itself grants email permission.
  assert.match(await read(consent, 200, human), /credentials: 'same-origin'/)
  await read(consent, 400, { ...human, ...write }, 'POST', '{}')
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
  await db.prepare("INSERT INTO projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at) VALUES ('work','fixture-work','Fixture Work','https://work.example','https://work.example/','Design','Building',1,1,1)").run()
  await db.prepare("INSERT INTO builders(id,slug,name,type,published_at,created_at) VALUES ('maker','fixture-maker','Fixture Maker','Person',1,1)").run()
  await db.prepare("INSERT INTO project_builders(project_id,builder_id,verified_at) VALUES ('work','maker',1)").run()
  async function detail(path, endpoint) {
    await read(path, 401)
    const html = await read(path, 200, human)
    const head = html.split('</head>')[0]
    assert.match(head, /<title>[^<]+<\/title>/)
    assert.match(head, /name="description" content="[^"]+"/)
    assert.match(html, /<h1\b/)
    assert.match(head, /name="robots" content="noindex/)
    assert.ok(head.includes('rel="canonical" href="' + origin + path + '"'))
    assert.ok(head.includes('property="og:url" content="' + origin + path + '"'))
    assert.ok(head.includes('href="' + origin + endpoint + '"'))
    const match = head.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)
    assert.ok(match, path)
    const [page, entity] = JSON.parse(match[1])['@graph']
    assert.equal(page.url, origin + path)
    assert.equal(entity.url, page.url)
    assert.equal(page.mainEntity['@id'], entity['@id'])
    assert.doesNotMatch(await read(path + '?filter=1', 200, human), /application\/ld\+json/)
    return entity
  }
  const work = await detail('/product/fixture-work', '/api/projects/fixture-work')
  const maker = await detail('/builder/fixture-maker', '/api/builders/fixture-maker')
  assert.equal(work.sameAs, 'https://work.example/')
  assert.equal(work.creator[0]['@id'], maker['@id'])
  assert.equal(maker['@reverse'].creator[0]['@id'], work['@id'])
  assert.doesNotMatch(login, /application\/ld\+json/)
  assert.equal(await read('/robots.txt', 200, human), 'User-agent: *\nDisallow: /\n')
  assert.match(await read('/llms.txt', 200, human), /Indexing is disabled/)
  assert.doesNotMatch(await read('/sitemap.xml', 200, human), /<loc>/)
})
