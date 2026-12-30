import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { migrationFiles } from './test-database.ts'

const wrangler = createRequire(realpathSync('node_modules/wrangler/package.json'))
const { Miniflare } = wrangler('miniflare')
const { build } = wrangler('esbuild')

test('compiled Discover HTTP routes with disposable D1', async (t) => {
  const bundle = await build({
    entryPoints: ['.output/server/index.mjs'], write: false, bundle: true, platform: 'neutral', format: 'esm',
    external: ['node:*', 'cloudflare:*'], target: 'es2022', logLevel: 'silent',
  })
  const worker = new Miniflare({
    cf: false,
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-28', compatibilityFlags: ['nodejs_compat'],
    host: '127.0.0.1', d1Databases: { DB: 'test-discover' }, d1Persist: false,
    bindings: {
      NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_' + Buffer.from('qa.clerk.accounts.dev$').toString('base64'),
      NUXT_CLERK_SECRET_KEY: 'sk_test_only_local_placeholder',
    },
    outboundService: () => new Response(null, { status: 403 }),
  })
  t.after(() => worker.dispose())
  const db = await worker.getD1Database('DB')
  for (const file of migrationFiles) {
    for (const stmt of readFileSync('drizzle/' + file, 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) await db.prepare(stmt).run()
    }
  }
  const origin = (await worker.ready).origin
  const url = origin + '/api/discover'
  const page = async (exclude = []) => {
    const res = await fetch(url + '?seed=demo14' + (exclude.length ? '&exclude=' + exclude.join(',') : ''))
    assert.equal(res.status, 200)
    return (await res.json()).data
  }
  const add = async (i) => {
    const id = 'project-' + i
    const site = 'https://' + id + '.example/'
    await db.prepare(`INSERT INTO projects (id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
      VALUES (?,?,?,?,?,'Design','Building',?,1,1)`).bind(id, id, id, site, site, i <= 40 ? i : null).run()
  }
  assert.equal((await page()).projects.length, 0)
  for (let i = 1; i <= 5; i++) await add(i)
  const small = await page()
  assert.equal(small.projects.length, 5)
  assert.equal(small.hasMore, false)
  for (let i = 6; i <= 41; i++) await add(i)
  const first = await page()
  const session = crypto.randomUUID()
  const post = (data = {}, headers = {}) => fetch(url + '/impressions', {
    method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', origin, ...headers },
    body: JSON.stringify({ session, ids: ['project-40', 'project-41', 'absent'], analytics: true, ...data }),
  })
  const count = async () => (await db.prepare('select count(*) n from discover_impressions').first()).n
  assert.equal((await post({ count: 4 })).status, 400)
  assert.equal((await post({}, { origin: 'https://other.example' })).status, 403)
  await post({}, { 'user-agent': 'HeadlessChrome' })
  const totals = [await count()]
  for (const data of [{}, {}, { session: crypto.randomUUID() }]) {
    assert.equal((await post(data)).status, 200)
    totals.push(await count())
  }
  assert.deepEqual(totals, [0, 1, 1, 2])
  const actionId = crypto.randomUUID()
  const sendAction = (more = {}, headers = {}) => fetch(url + '/activity', {
    method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', origin, ...headers },
    body: JSON.stringify({ session, id: actionId, resource: 'project-40', source: 'discover', analytics: true, kind: 'project_view', ...more }),
  })
  assert.equal((await sendAction({ analytics: false })).status, 400)
  assert.equal((await sendAction({ count: 123 })).status, 400)
  assert.equal((await sendAction({}, { origin: 'https://other.example' })).status, 403)
  assert.equal((await sendAction({ resource: 'project-41' })).status, 200)
  await sendAction({}, { 'user-agent': 'HeadlessChrome' })
  const activityCount = async () => (await db.prepare('select count(*) n from discovery_events').first()).n
  assert.equal(await activityCount(), 0)
  assert.equal((await sendAction()).status, 200)
  assert.equal((await sendAction()).status, 200)
  assert.equal(await activityCount(), 1)
  const ids = first.projects.map(p => p.id)
  const second = await page(ids)
  ids.push(...second.projects.map(p => p.id))
  const third = await page(ids)
  ids.push(...third.projects.map(p => p.id))
  const sizes = [first, second, third].map(p => p.projects.length)
  console.log('Worker D1', { sizes, unique: new Set(ids).size, totals })
  assert.deepEqual(sizes, [18, 18, 4])
  assert.equal(new Set(ids).size, 40)
  assert.equal(third.hasMore, false)
  assert.deepEqual((await db.prepare('pragma foreign_key_check').all()).results, [])
})
