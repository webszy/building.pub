import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { codexClient } from './codex-mcp-check.mjs'
import { checkPublication, checkResult, checkPrivacy } from './publication-check.mjs'

const wrangler = createRequire(realpathSync('node_modules/wrangler/package.json'))
const { Miniflare } = wrangler('miniflare')
const { build } = wrangler('esbuild')

const remote = process.env.BUILDING_PUB_TEST_REMOTE === '1'
const useCodex = process.env.BUILDING_PUB_TEST_CODEX === '1'

async function sdkClient(t, url) {
  const client = new Client({ name: 'fixture', version: '0.5.0' }, { capabilities: {} })
  t.after(() => client.close())
  await client.connect(url.endsWith('/api/mcp') ? new StreamableHTTPClientTransport(new URL(url)) : new StdioClientTransport({ command: process.execPath, args: ['scripts/mcp/server.mjs'],
    env: { BUILDING_PUB_API_BASE_URL: url } }))
  return client
}

function resultId(url) {
  // The simulated production origin is dispatched in-process through Miniflare only.
  assert.match(url, /^https:\/\/building\.pub\/submission-result\/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  return url.split('/').at(-1)
}

test(`anonymous ${useCodex ? 'Codex' : 'SDK'} ${remote ? 'Streamable HTTP' : 'stdio'} MCP, HTTP, local Queue and SSR on one built Worker`, { timeout: 90000 }, async (t) => {
  // Only the final email transport is replaced. The built queue consumer still
  // selects recipients and performs the publication and idempotency checks.
  const mail = []
  const invitations = []
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import worker from './.output/server/index.mjs'
      function capture(env) {
          const PUBLICATION_EMAIL = {
            async send(message) {
              const response = await env.CAPTURE.fetch('https://capture.invalid/', {
                method: 'POST', body: JSON.stringify(message),
              })
              return response.json()
            },
          }
          return { ...env, PUBLICATION_EMAIL }
      }
      export default {
        fetch(request, env, ctx) {
          const headers = new Headers(request.headers)
          headers.set('host', new URL(request.url).host)
          return worker.fetch(new Request(request, { headers }), capture(env), ctx)
        },
        queue: (batch, env, ctx) => worker.queue(batch, capture(env), ctx),
        scheduled: (controller, env, ctx) => worker.scheduled(controller, capture(env), ctx),
      }
    ` },
    write: false, bundle: true, platform: 'neutral', format: 'esm',
    external: ['node:*', 'cloudflare:*'], target: 'es2022', logLevel: 'silent',
  })
  const webhookKey = randomBytes(32)
  const bindings = {
    CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_' + webhookKey.toString('base64'),
    APP_ENVIRONMENT: 'production', APP_URL: 'https://building.pub',
    PUBLICATION_EMAIL_ENABLED: 'true', PUBLICATION_EMAIL_FROM: 'notices@building.example',
  }
  const mf = new Miniflare({
    cf: false,
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-28', compatibilityFlags: ['nodejs_compat'],
    host: '127.0.0.1', d1Databases: { DB: 'test-intake' }, d1Persist: false,
    queueProducers: { INTAKE_QUEUE: { queueName: 'intake', deliveryDelay: 1 } },
    queueConsumers: { intake: { maxBatchSize: 1, maxRetries: 5 } },
    bindings: {
      ...bindings,
      // Production-shaped placeholder avoids dev-browser setup on ordinary public product pages.
      NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.fixture.invalid$').toString('base64'),
      NUXT_CLERK_SECRET_KEY: 'sk_test_only_local_placeholder',
    },
    serviceBindings: { CAPTURE: async (req) => {
      const message = await req.json()
      if (message.subject === 'Confirm a one-time building.pub notice') invitations.push(message)
      else mail.push(message)
      return Response.json({ messageId: crypto.randomUUID() })
    } },
    outboundService: () => new Response(null, { status: 403 }),
  })
  t.after(() => mf.dispose())
  const d1 = await mf.getD1Database('DB')
  for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
    for (const statement of readFileSync('drizzle/' + file, 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await d1.prepare(statement).run()
    }
  }
  await d1.prepare("INSERT INTO users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) VALUES ('tester','test','admin',1,1,1)").run()
  const url = (await mf.ready).origin + '/api/v1'
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/api\/v1$/)
  const client = await (useCodex ? codexClient : sdkClient)(t, remote ? (await mf.ready).origin + '/api/mcp' : url)
  // Keep both MCP transports connected to the same running Worker and D1.
  const peer = await sdkClient(t, remote ? url : (await mf.ready).origin + '/api/mcp')
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args })
    checkPrivacy(JSON.stringify(result))
    const payload = result.structuredContent ?? JSON.parse(result.content.at(-1).text)
    assert.equal(payload.success, true, name + ' ' + payload.code)
    if (name.startsWith('submit_')) {
      assert.ok(result.content[0].text.includes(payload.data.url))
      if (payload.data.builderUrl) assert.ok(result.content[0].text.includes(payload.data.builderUrl))
      assert.doesNotMatch(JSON.stringify(payload), /Private proof|receiptId|codeHash|reviewNote|sourceUrl|evidence/)
    }
    if (name.startsWith('get_') || name.startsWith('search_')) {
      const other = await peer.callTool({ name, arguments: args })
      checkPrivacy(JSON.stringify(other))
      assert.deepEqual(other.structuredContent, payload)
    }
    return payload
  }
  const { tools } = await client.listTools()
  const schema = await call('get_submission_schema')
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'get_builder', 'get_project', 'get_submission_schema', 'search_builders', 'search_projects', 'submit_builder', 'submit_project', 'subscribe_submission_email',
  ])
  for (const tool of tools) assert.deepEqual(tool.inputSchema, schema.data.tools[tool.name].inputSchema)
  assert.equal(schema.data.tools.subscribe_submission_email.path, '/submission-emails')

  const project = { name: 'Private draft', projectUrl: 'https://one.example', category: 'Design', stage: 'Building',
    batchId: 'QA', sourceUrl: 'https://one.example', confirmed: true, adultTermsAccepted: true }
  const joint = {
    ...project, builder: { name: 'Fixture', slug: 'fixture', type: 'Team', sourceUrl: 'https://fixture.example' },
    evidenceUrl: 'https://fixture.example', evidence: 'Private proof',
    projectContactEmail: 'qa-official@one.example', contactSourceUrl: 'https://one.example/contact',
  }
  const { data: one } = await call('submit_project', { ...joint, idempotencyKey: 'first-test' })
  assert.equal(one.status, 'accepted')
  const first = resultId(one.url)
  const builder = resultId(one.builderUrl)
  assert.notEqual(first, builder)
  await checkResult(mf, first, 'waiting')
  await checkResult(mf, builder, 'waiting')
  const replay = await fetch(url + '/submissions/projects', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'first-test' },
    body: JSON.stringify(joint), redirect: 'error',
  })
  assert.equal(replay.status, 202)
  assert.deepEqual((await replay.json()).data, one)
  const { data: other } = await call('submit_project', {
    ...project, projectUrl: 'https://two.example', sourceUrl: 'https://two.example', idempotencyKey: 'second-test',
  })
  const { data: rejected } = await call('submit_builder', {
    name: 'Private applicant', slug: 'declined', type: 'Person', sourceUrl: 'https://declined.example',
    confirmed: true, adultTermsAccepted: true, idempotencyKey: 'declined-test',
  })
  assert.equal(other.status, 'accepted')
  assert.equal(rejected.status, 'accepted')
  const second = resultId(other.url)
  const declined = resultId(rejected.url)
  assert.notEqual(first, second)
  for (let i = 0; i < 75; i++) {
    if (!(await d1.prepare("select count(*) n from agent_jobs where state in ('unsent','queued')").first()).n) break
    await wait(200)
  }
  assert.deepEqual((await d1.prepare("select state,error from agent_jobs where state!='succeeded'").all()).results, [])
  assert.equal((await d1.prepare("select count(*) n from submissions where status='pending'").first()).n, 2)
  assert.equal((await d1.prepare("select count(*) n from builder_submissions where status='pending'").first()).n, 2)
  assert.equal((await d1.prepare('select project_submission_id from builder_submissions where id=?').bind(builder).first()).project_submission_id, first)
  assert.equal((await d1.prepare('select builder_result_id from agent_jobs where id=?').bind(first).first()).builder_result_id, builder)
  assert.equal((await d1.prepare('select count(*) n from agent_jobs').first()).n, 3)
  // The second project was accepted without an address. Supply only a candidate for review.
  await checkResult(mf, second, 'waiting')
  await call('subscribe_submission_email', {
    resultId: second, email: 'qa-official@two.example', contactSourceUrl: 'https://two.example/contact',
  })
  assert.equal((await call('search_projects', { url: project.projectUrl })).data.items.length, 0)
  assert.equal((await call('search_builders', { slug: 'fixture' })).data.items.length, 0)
  for (const [method, suffix] of [['GET', ''], ['POST', '/supplements']]) {
    const res = await fetch(url + '/submissions/' + first + suffix, { method, redirect: 'error' })
    assert.equal(res.status, 404)
    assert.doesNotMatch(await res.text(), /Private draft|Private proof/)
  }
  const post = async (body, status, headers = {}) => {
    const res = await fetch(url + '/submissions/projects', {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID(), ...headers },
      body: JSON.stringify(body), redirect: 'error',
    })
    const reply = await res.text()
    checkPrivacy(reply)
    assert.equal(res.status, status, reply.slice(0, 90))
    assert.doesNotMatch(reply, /submission-result|Private draft|Private proof|reviewNote|codeHash|receiptId/)
    if (status === 429) assert.ok(Number(res.headers.get('retry-after')) > 0)
  }
  await post(project, 409)
  await post({ ...project, reviewedBy: 'tester' }, 400, { authorization: 'Bearer obsolete' })
  await post({ ...project, builderReceiptId: builder }, 400)
  await post(project, 403, { origin: 'https://other.example' })
  await post(project, 415, { 'content-type': 'text/plain' })
  await post({ ...project, description: 'x'.repeat(17000) }, 413)
  const disabled = await mf.dispatchFetch('https://building.pub/api/admin/agent-tokens', { redirect: 'manual' })
  assert.equal(disabled.status, 404)
  await checkPublication(mf, d1, call, { builder, first, second, declined, mail, invitations, bindings })
  assert.equal(invitations.length, 4)
  const { data: duplicate } = await call('submit_project', { ...project, idempotencyKey: 'already-published' })
  assert.equal(duplicate.status, 'already_exists')
  assert.equal(duplicate.url, 'https://building.pub/product/first')
  assert.equal((await d1.prepare('select count(*) n from submissions').first()).n, 2)
  await d1.prepare("update submission_rate_limits set attempt_count=5 where bucket_key like 'write:%'").run()
  await post({ ...project, projectUrl: 'https://limit.example' }, 429, { 'x-forwarded-for': '192.0.2.200' })
  assert.equal((await d1.prepare('select count(*) n from agent_jobs').first()).n, 3)

  if (!remote && !useCodex) {
    await d1.prepare("update submission_rate_limits set attempt_count=60,window_started_at=unixepoch() where bucket_key like 'v1:%'").run()
    const limited = await client.callTool({ name: 'get_submission_schema', arguments: {} })
    assert.equal(limited.structuredContent.code, 'RATE_LIMITED')
    assert.ok(limited.structuredContent.retryAfterSeconds > 0)
  }
  const worker = await mf.getWorker()
  await d1.prepare("insert into agent_jobs(id,operation,idem_key,payload,state,created) values('idle','project','expired','{}','unsent',1)").run()
  await worker.scheduled({ cron: '*/10 * * * *' })
  assert.equal(await d1.prepare("select state from agent_jobs where id='idle'").first('state'), 'failed')
  // Exercise the built Nitro adapter, not just the isolated Clerk verifier.
  const body = JSON.stringify({ object: 'event', type: 'user.deleted', data: { id: 'test', deleted: true } })
  const id = 'msg_' + crypto.randomUUID()
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', webhookKey).update([id, timestamp, body].join('.')).digest('base64')
  const deliver = (payload, headers = {}) => mf.dispatchFetch('https://building.pub/api/webhooks/clerk', {
    method: 'POST', body: payload, headers: {
      ...headers,
      'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature,
    },
  })
  const disabledAt = () => d1.prepare("select disabled_at from users where id='tester'").first('disabled_at')
  assert.equal((await deliver('x'.repeat(65537))).status, 413)
  assert.equal((await deliver(body + ' ')).status, 400)
  assert.equal(await disabledAt(), null)
  assert.equal((await deliver(body)).status, 200)
  assert.ok(await disabledAt())
  assert.equal((await deliver(body, { 'content-length': String(Buffer.byteLength(body)) })).status, 200)
})
