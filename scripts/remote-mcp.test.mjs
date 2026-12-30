import assert from 'node:assert/strict'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createTestDatabase } from './test-database.ts'
import { deliver } from '../server/services/agent/intake.ts'
import { contactCandidate } from '../server/services/submission-email.ts'

const h3 = createRequire(realpathSync(new URL('../node_modules/nuxt/package.json', import.meta.url)))('h3')
Object.assign(globalThis, h3)
const mcp = (await import('../server/api/mcp.ts')).default
const api = (await import('../server/api/v1/[...path].ts')).default
const result = (await import('../server/middleware/submission-result.ts')).default
const project = {
  projectUrl: 'https://intake.example', name: 'Private recommendation', category: 'Design', stage: 'Building',
  sourceUrl: 'https://intake.example/source', batchId: 'loopback', idempotencyKey: 'loopback-first', confirmed: true, adultTermsAccepted: true,
}
const builder = {
  name: 'Private author', slug: 'recommended', type: 'Person', sourceUrl: 'https://author.example',
  idempotencyKey: 'loopback-builder', confirmed: true, adultTermsAccepted: true,
}

async function setup(t, overrides = {}) {
  const { database, sqlite, binding, close } = createTestDatabase()
  sqlite.exec(`
    insert into projects(id,slug,name,website_url,normalized_url,stage,category,created_at,updated_at,published_at)
      values ('p','public','Public tool','https://work.example','https://work.example/','Building','Design',1,2,1),
             ('h','hidden','Private listing','https://hidden.example','https://hidden.example/','Building','Design',1,2,null);
    insert into builders(type,id,slug,name,created_at,published_at) values ('Team','b','studio','Public studio',1,1),('Team','u','draft','Private author',1,1);
    insert into project_builders(project_id,builder_id,verified_at,verified_by,evidence)
      values ('p','b',1,'private-reviewer','Private proof'),('h','u',1,'private-reviewer','Private proof');
  `)
  const queue = []
  const env = { APP_ENVIRONMENT: 'development', DB: binding,
    PUBLICATION_EMAIL_ENABLED: 'true', PUBLICATION_EMAIL_FROM: 'test@intake.example',
    PUBLICATION_EMAIL: { send: assert.fail }, INTAKE_QUEUE: { async send(body) { queue.push(body) } }, ...overrides }
  const app = h3.createApp()
  app.use(async (event) => {
    event.context.cloudflare = { env }
    const path = h3.getRequestURL(event).pathname
    if (path === '/api/mcp') return mcp(event)
    if (path.startsWith('/api/v1/')) return api(event)
    if (path.startsWith('/submission-result/')) {
      // Test the actual middleware state here. The Worker suite renders Nuxt HTML.
      await result(event)
      return { state: event.context.submissionResult, url: event.context.submissionResultUrl }
    }
  })
  const server = createServer(h3.toNodeListener(app))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  env.APP_URL = overrides.APP_URL ?? origin
  const endpoint = new URL('/api/mcp', origin)
  const client = new Client({ name: 'loopback-test', version: '0.5' })
  t.after(async () => {
    await client.close()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    close()
  })
  const transport = new StreamableHTTPClientTransport(endpoint)
  async function connect() {
    await client.connect(transport)
    assert.equal(transport.protocolVersion, '2025-11-25')
    assert.ok(client.getServerCapabilities().tools)
  }
  async function call(name, args = {}) {
    const response = await client.callTool({ name, arguments: args })
    assert.doesNotMatch(JSON.stringify(response), /Private (proof|reviewer|listing|author|recommendation)|private-reviewer|@intake\.example|intake\.example\/(source|contact)|codeHash|ownerUserId|reviewNote/)
    assert.equal(response.isError, false, name + ' ' + response.structuredContent?.code)
    return response.structuredContent.data
  }
  const submitHTTP = ({ idempotencyKey, ...body }) => fetch(origin + '/api/v1/submissions/projects', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey }, body: JSON.stringify(body),
  })
  return { origin, endpoint, client, database, sqlite, queue, connect, call, submitHTTP }
}

test('Streamable HTTP SDK discovers anonymous tools and reads the same public entries as v1', async (t) => {
  const { origin, client, call, connect, sqlite } = await setup(t)
  sqlite.exec(`update projects set tagline='Site only', description='Site only', logo_url='https://image.example/logo',
    preview_image_url='https://image.example/shot' where id='p';
    update builders set headline='Site only', bio='Site only', avatar_url='https://image.example/face',
    github_url='https://github.com/reviewfixture' where id='b'`)
  await connect()
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'get_builder', 'get_project', 'get_submission_schema', 'search_builders', 'search_projects',
    'submit_builder', 'submit_project', 'subscribe_submission_email',
  ])
  const schema = await call('get_submission_schema')
  for (const tool of tools) assert.deepEqual(tool.inputSchema, schema.tools[tool.name].inputSchema)
  assert.equal(schema.termsUrl, origin + '/terms')
  assert.equal(schema.privacyUrl, origin + '/privacy')
  for (const name of ['submit_project', 'submit_builder']) {
    assert.ok(schema.tools[name].inputSchema.required.includes('adultTermsAccepted'))
  }
  const projects = await call('search_projects', { url: 'https://work.example/?utm_source=fixture' })
  const builders = await call('search_builders', { slug: 'studio' })
  assert.deepEqual(projects.items.map(row => row.id), ['p'])
  assert.deepEqual(builders.items.map(row => row.id), ['b'])
  for (const [kind, id, path] of [['project', 'p', '/product/public'], ['builder', 'b', '/builder/studio']]) {
    const item = await call('get_' + kind, { idOrSlug: 'id:' + id })
    const http = await fetch(origin + '/api/v1/' + kind + 's/id:' + id)
    assert.equal(http.status, 200)
    assert.deepEqual(item, (await http.json()).data)
    assert.equal(item.publicUrl, origin + path)
    assert.ok(Number.isFinite(Date.parse(item.updatedAt)))
    const exact = kind === 'project' ? projects : builders
    const fuzzy = await call('search_' + kind + 's', { q: 'Public' })
    assert.equal(fuzzy.items.length, 1)
    assert.deepEqual(exact.items, fuzzy.items)
    const httpSearch = await fetch(origin + '/api/v1/' + kind + 's?q=Public')
    assert.deepEqual((await httpSearch.json()).data, fuzzy)
    for (const record of [item, ...exact.items]) {
      assert.doesNotMatch(JSON.stringify(record), /Site only|image\.example|reviewfixture|tagline|description|logoUrl|avatarUrl|previewImageUrl|bio|headline|githubUrl|summary|evidence/)
    }
    const linked = kind === 'project' ? item.builders : item.projects
    assert.deepEqual(Object.keys(linked[0]).sort(), ['id', 'name', 'publicUrl', 'slug'])
  }
})

test('HTTP and MCP require age and terms acceptance independently of draft confirmation', async t => {
  const { endpoint, submitHTTP, queue } = await setup(t)
  for (const adultTermsAccepted of [undefined, false, 'true', 1]) {
    const http = await submitHTTP({ ...project, adultTermsAccepted })
    assert.equal(http.status, 400)
    assert.deepEqual((await http.json()).fields, ['adultTermsAccepted'])
    for (const [name, data] of [['submit_builder', builder], ['submit_project', project]]) {
      const { result } = await post(endpoint, invoke(name, { ...data, adultTermsAccepted }))
      assert.equal(result.isError, true)
      assert.deepEqual(result.structuredContent.fields, ['adultTermsAccepted'])
    }
  }
  assert.equal(queue.length, 0)
})

test('Remote and HTTP replays share a durable job, a pending result and one official candidate', async (t) => {
  const { origin, database, sqlite, queue, call, connect, submitHTTP } = await setup(t, { APP_URL: 'https://fixture.example' })
  await connect()
  const accepted = await call('submit_project', project)
  assert.equal(accepted.status, 'accepted')
  const id = accepted.url.split('/').at(-1)
  assert.equal(accepted.url, 'https://fixture.example/submission-result/' + id)
  assert.deepEqual(await call('submit_project', project), accepted)
  const http = await submitHTTP(project)
  assert.equal(http.status, 202)
  assert.deepEqual((await http.json()).data, accepted)
  assert.deepEqual(queue, [{ v: 2, id }])
  const checkWaiting = async () => {
    const response = await fetch(origin + new URL(accepted.url).pathname, { redirect: 'error' })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.match(response.headers.get('x-robots-tag'), /noindex/)
    assert.deepEqual(await response.json(), { state: 'waiting', url: accepted.url })
  }
  await checkWaiting()
  const candidate = { email: 'business@intake.example', contactSourceUrl: 'https://intake.example/contact' }
  const added = await call('subscribe_submission_email', { resultId: id, ...candidate })
  assert.deepEqual(await call('subscribe_submission_email', { resultId: id, ...candidate, email: 'other@intake.example' }), added)
  assert.deepEqual(await contactCandidate(database, id), candidate)
  let acks = 0
  await deliver(database, { body: queue.shift(), attempts: 1, ack: () => acks++, retry: assert.fail })
  assert.equal(acks, 1)
  assert.equal(sqlite.prepare("select count(*) n from submissions where status='pending'").get().n, 1)
  assert.equal(sqlite.prepare('select count(*) n from agent_jobs').get().n, 1)
  assert.equal((await call('search_projects', { url: project.projectUrl })).items.length, 0)
  assert.deepEqual(await call('submit_project', project), accepted)
  assert.equal(queue.length, 0)
  await checkWaiting()
  const profile = await call('submit_builder', builder)
  assert.equal(profile.status, 'accepted')
  assert.notEqual(profile.url, accepted.url)
  await deliver(database, { body: queue.shift(), attempts: 1, ack: () => acks++, retry: assert.fail })
  assert.equal(acks, 2)
  assert.equal(sqlite.prepare("select count(*) n from builder_submissions where status='pending'").get().n, 1)
  assert.equal((await call('search_builders', { slug: builder.slug })).items.length, 0)
})

const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 'fixture', method, params })
const invoke = (name, args) => rpc('tools/call', { name, arguments: args })
async function post(endpoint, message, status = 200, headers = {}) {
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-11-25', ...headers },
    body: typeof message === 'string' ? message : JSON.stringify(message),
  })
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control'), /no-store/)
  if (status === 429) assert.ok(Number(response.headers.get('retry-after')) > 0)
  if (status === 202) return assert.equal(await response.text(), '')
  const body = await response.json()
  assert.equal(body.jsonrpc, '2.0')
  if (status === 200) assert.equal(body.id, message.id)
  else assert.ok(Number.isInteger(body.error.code))
  return body
}

test('legacy initialization and versioned discovery work without sessions, inconsistent metadata fails', async (t) => {
  const { endpoint, origin } = await setup(t)
  const clientInfo = { name: 'fixture', version: '0.5' }
  const protocolVersion = '2025-06-18'
  const headers = { 'mcp-protocol-version': protocolVersion, origin }
  const init = await post(endpoint, rpc('initialize', { clientInfo, protocolVersion, capabilities: {} }), 200, headers)
  assert.equal(init.result.protocolVersion, protocolVersion)
  await post(endpoint, { jsonrpc: '2.0', method: 'notifications/initialized' }, 202, headers)
  assert.equal((await post(endpoint, rpc('tools/list'), 200, headers)).result.tools.length, 8)
  const version = '2026-07-28'
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': version,
    'io.modelcontextprotocol/clientInfo': clientInfo,
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  const modern = { 'mcp-protocol-version': version, 'mcp-method': 'server/discover' }
  const info = await post(endpoint, rpc('server/discover', { _meta }), 200, modern)
  assert.ok(info.result.supportedVersions.includes(version))
  assert.equal(info.result.resultType, 'complete')
  const command = rpc('tools/call', { _meta, name: 'get_project', arguments: { idOrSlug: 'slug:public' } })
  const mirrored = { ...modern, 'mcp-method': 'tools/call', 'mcp-name': 'get_project' }
  const result = await post(endpoint, command, 200, mirrored)
  assert.equal(result.result.structuredContent.data.publicUrl, origin + '/product/public')
  await post(endpoint, command, 400, { ...mirrored, 'mcp-name': 'submit_project' })
  await post(endpoint, command, 400, modern)
  await post(endpoint, rpc('server/discover'), 400, modern)
  await post(endpoint, rpc('ping'), 400, { 'mcp-protocol-version': 'unknown' })
})

test('the transport rejects bad origins, missing media types, malformed RPC and byte-limit overflows', async (t) => {
  const { endpoint, queue } = await setup(t)
  const message = invoke('submit_project', project)
  const get = await fetch(endpoint)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  await get.text()
  await post(endpoint, message, 403, { origin: 'https://untrusted.example', 'x-forwarded-host': 'untrusted.example' })
  await post(endpoint, message, 403, { 'sec-fetch-site': 'cross-site' })
  await post(endpoint, message, 415, { 'content-type': 'text/plain' })
  await post(endpoint, message, 406, { accept: 'application/json' })
  await post(endpoint + '?returnUrl=anything', message, 400)
  assert.equal((await post(endpoint, '{', 400)).error.code, -32700)
  await post(endpoint, [message, message], 400)
  await post(endpoint, { ...message, id: null }, 400)
  await post(endpoint, JSON.stringify(message).padEnd(20481), 413)
  await post(endpoint, invoke('submit_project', { ...project, description: '字'.repeat(5500) }), 413)
  await post(endpoint, invoke('subscribe_submission_email', { email: 'a'.repeat(4097) }), 413)
  assert.equal(queue.length, 0)
})

test('private resources and authority fields are rejected without leaking evidence or draft data', async (t) => {
  const { endpoint, queue, sqlite } = await setup(t, { APP_URL: 'https://fixture.example' })
  for (const name of ['get_submission_status', 'supplement_submission', 'approve', 'manage', 'get_submission_email']) {
    const invalid = await post(endpoint, invoke(name, {}), 400)
    assert.equal(invalid.error.code, -32602)
  }
  assert.equal((await post(endpoint, rpc('admin/approve'), 404)).error.code, -32601)
  for (const [name, body, code] of [
    ['get_project', { idOrSlug: 'id:h' }, 'NOT_FOUND'],
    ['get_builder', { idOrSlug: 'slug:draft' }, 'NOT_FOUND'],
    ['submit_project', { ...project, status: 'approved', owner: 'private-reviewer' }, 'INVALID_FIELDS'],
    ['submit_builder', { ...builder, approved: true }, 'INVALID_FIELDS'],
    ['subscribe_submission_email', { resultId: crypto.randomUUID(), email: 'test@intake.example', contactSourceUrl: 'https://intake.example/contact' }, 'NOT_FOUND'],
  ]) {
    const { result } = await post(endpoint, invoke(name, body))
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.code, code)
    assert.doesNotMatch(JSON.stringify(result), /Private|private-reviewer|@intake\.example|intake\.example\/contact/)
  }
  assert.equal(queue.length, 0)
  assert.equal(sqlite.prepare('select count(*) n from submission_notifications').get().n, 0)
})

test('the same loopback writer cannot gain additional capacity by switching between v1 and Remote MCP', async (t) => {
  const { endpoint, queue, sqlite, submitHTTP } = await setup(t, { INTAKE_WRITES: '1' })
  const first = await submitHTTP(project)
  assert.equal(first.status, 202)
  const replay = await post(endpoint, invoke('submit_project', project))
  assert.deepEqual(replay.result.structuredContent.data, (await first.json()).data)
  const second = { ...project, projectUrl: 'https://second.example', idempotencyKey: 'loopback-second' }
  await post(endpoint, invoke('submit_project', second), 429, { 'x-forwarded-for': '192.0.2.9', 'cf-connecting-ip': '192.0.2.9' })
  assert.equal(queue.length, 1)
  assert.equal(sqlite.prepare('select count(*) n from agent_jobs').get().n, 1)
})

test('stdio forwards only valid delay seconds from a 429 Retry-After header', async (t) => {
  let retry
  const server = createServer((_req, response) => {
    if (retry !== undefined) response.setHeader('Retry-After', retry)
    response.writeHead(429, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ success: false, code: 'RATE_LIMITED' }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = new Client({ name: 'stdio-retry-test', version: '1' })
  t.after(async () => {
    await client.close()
    server.closeAllConnections()
    server.close()
  })
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['scripts/mcp/server.mjs'],
    env: { BUILDING_PUB_API_BASE_URL: 'http://127.0.0.1:' + server.address().port + '/api/v1' },
  }))
  for (retry of ['17', undefined, 'invalid', '-1', '0.5', '1e2']) {
    const result = await client.callTool({ name: 'get_submission_schema', arguments: {} })
    assert.equal(result.structuredContent.code, 'RATE_LIMITED')
    assert.equal(result.structuredContent.retryAfterSeconds, retry === '17' ? 17 : undefined)
  }
})
