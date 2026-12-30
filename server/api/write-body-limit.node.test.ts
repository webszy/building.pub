import assert from 'node:assert/strict'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import http, { type RequestListener } from 'node:http'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { metadataErrorBody } from '../utils/metadata/errors.ts'

type ServerEvent = Parameters<typeof getRequestURL>[0]
type Handler = (event: ServerEvent) => Promise<unknown>
interface TestApp {
  use: (handler: Handler) => void
}
interface ApiBody {
  success: boolean
  code?: string
  error?: { code: string, message: string }
  data?: { title?: string }
}
interface HttpResult {
  status: number | undefined
  body: ApiBody
  connection: string | undefined
}
type Framing = 'length' | 'chunked' | 'no-length'

function paddedJson(base: Record<string, string | boolean>, size: number): Buffer {
  const overhead = Buffer.byteLength(JSON.stringify({ ...base, pad: '' }))
  const bytes = Buffer.from(JSON.stringify({ ...base, pad: 'a'.repeat(size - overhead) }))
  assert.equal(bytes.byteLength, size)
  return bytes
}

function sendHttp(port: number, path: string, bytes: Buffer, framing: Framing, incomplete = false): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'connection': 'keep-alive',
        ...(framing === 'length' ? { 'content-length': String(bytes.byteLength) } : {}),
        ...(framing === 'chunked' ? { 'transfer-encoding': 'chunked' } : {}),
      },
    }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('error', reject)
      response.on('end', () => {
        try {
          const result = {
            status: response.statusCode,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as ApiBody,
            connection: response.headers.connection,
          }
          // The server must flush JSON and close even if the client never ends
          // its upload. A pending connection fails the request timeout below.
          if (incomplete) request.once('close', () => resolve(result))
          else resolve(result)
        } catch (error) {
          reject(error)
        }
      })
    })
    request.on('error', reject)
    request.setTimeout(2000, () => request.destroy(new Error('HTTP response timed out')))
    if (framing === 'length') request.end(bytes)
    else {
      request.flushHeaders()
      for (let offset = 0; offset < bytes.byteLength; offset += 257) {
        request.write(bytes.subarray(offset, offset + 257))
      }
      if (!incomplete) request.end()
    }
  })
}

test('real H3 Node HTTP enforces all four write limits without resetting the response', { timeout: 60_000 }, async (t) => {
  const requireFromNuxt = createRequire(realpathSync(new URL('../../node_modules/nuxt/package.json', import.meta.url)))
  const h3 = requireFromNuxt('h3') as {
    createApp: () => TestApp
    toNodeListener: (app: TestApp) => RequestListener
  }
  Object.assign(globalThis, h3)
  const clerkHook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@clerk/nuxt/server') {
        return {
          url: `data:text/javascript,${encodeURIComponent('export function clerkClient() { throw new Error("Clerk network is disabled in this test") }')}`,
          shortCircuit: true,
        }
      }
      return nextResolve(specifier, context)
    },
  })
  const originalFetch = globalThis.fetch
  let targetFetches = 0
  let databaseAccesses = 0
  let authCalls = 0
  let completedRequest: (() => void) | undefined
  globalThis.fetch = async () => {
    targetFetches += 1
    return new Response('<title>H3 &amp; QA</title>', { headers: { 'content-type': 'text/html' } })
  }
  const endpoints: Array<{ name: string, path: string, max: number, allowed: number, base: Record<string, string | boolean>, handler: Handler }> = [
    {
      name: 'metadata',
      path: '/api/metadata/extract',
      max: 8192,
      allowed: 200,
      base: { url: 'https://example.com' },
      handler: (await import('./metadata/extract.post.ts')).default,
    },
    {
      name: 'submission',
      path: '/api/submissions',
      max: 8192,
      allowed: 503,
      base: { projectUrl: 'https://example.com', adultTermsAccepted: true },
      handler: (await import('./submissions/index.post.ts')).default,
    },
    {
      name: 'approve',
      path: '/api/admin/submissions/11111111-1111-4111-8111-111111111111/approve',
      max: 16384,
      allowed: 401,
      base: { name: 'QA', websiteUrl: 'https://example.com', category: 'Developer Tools', stage: 'Building' },
      handler: (await import('./admin/submissions/[id]/approve.post.ts')).default,
    },
    {
      name: 'reject',
      path: '/api/admin/submissions/11111111-1111-4111-8111-111111111111/reject',
      max: 16384,
      allowed: 401,
      base: {},
      handler: (await import('./admin/submissions/[id]/reject.post.ts')).default,
    },
  ]
  const app = h3.createApp()
  app.use(async (event) => {
    const endpoint = endpoints.find(endpoint => endpoint.path === event.path)
    assert.ok(endpoint)
    const env = { METADATA_RATE_LIMITER: { limit: async () => ({ success: true }) } }
    Object.defineProperty(env, 'DB', {
      get() {
        databaseAccesses += 1
        return undefined
      },
    })
    Object.assign(event.context, {
      cloudflare: { env },
      auth: () => {
        authCalls += 1
        return { isAuthenticated: false }
      },
    })
    try {
      return await endpoint.handler(event)
    } finally {
      completedRequest?.()
    }
  })
  const server = http.createServer(h3.toNodeListener(app))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')

  try {
    for (const endpoint of endpoints) {
      const base: Record<string, string | boolean> = { ...endpoint.base }
      const unicodeBase = { ...base, note: '中文😀' }
      const cases: Array<{ name: string, bytes: Buffer, framing: Framing, expected: number, incomplete?: boolean }> = [
        { name: 'normal', bytes: Buffer.from(JSON.stringify(base)), framing: 'length', expected: endpoint.allowed },
        { name: 'exact limit', bytes: paddedJson(base, endpoint.max), framing: 'length', expected: endpoint.allowed },
        { name: 'exact limit without content-length', bytes: paddedJson(base, endpoint.max), framing: 'no-length', expected: endpoint.allowed },
        { name: 'exact limit chunked', bytes: paddedJson(base, endpoint.max), framing: 'chunked', expected: endpoint.allowed },
        { name: 'one byte over', bytes: paddedJson(base, endpoint.max + 1), framing: 'length', expected: 413 },
        { name: 'one byte over chunked', bytes: paddedJson(base, endpoint.max + 1), framing: 'chunked', expected: 413 },
        { name: 'multiple times over', bytes: paddedJson(base, endpoint.max * 8), framing: 'length', expected: 413 },
        { name: 'multiple times over without content-length', bytes: paddedJson(base, endpoint.max * 8), framing: 'no-length', expected: 413 },
        { name: 'unicode normal', bytes: Buffer.from(JSON.stringify(unicodeBase)), framing: 'chunked', expected: endpoint.allowed },
        { name: 'unicode exact limit', bytes: paddedJson(unicodeBase, endpoint.max), framing: 'chunked', expected: endpoint.allowed },
        { name: 'unicode one byte over', bytes: paddedJson(unicodeBase, endpoint.max + 1), framing: 'chunked', expected: 413 },
        { name: 'empty', bytes: Buffer.alloc(0), framing: 'chunked', expected: 400 },
        { name: 'malformed JSON', bytes: Buffer.from('{'), framing: 'length', expected: 400 },
        { name: 'invalid UTF-8', bytes: Buffer.from([0xff, 0xfe]), framing: 'chunked', expected: 400 },
        { name: 'unfinished oversized upload', bytes: paddedJson(base, endpoint.max + 1), framing: 'chunked', incomplete: true, expected: 413 },
      ]
      for (const scenario of cases) {
        await t.test(`${endpoint.name} / ${scenario.name}`, { timeout: 4000 }, async () => {
          const before = { targetFetches, databaseAccesses, authCalls }
          const result = await sendHttp(address.port, endpoint.path, scenario.bytes, scenario.framing, scenario.incomplete)
          assert.equal(result.status, scenario.expected)
          if (scenario.expected === 413) {
            assert.equal(result.connection, 'close')
            assert.equal(result.body.success, false)
            if (endpoint.name === 'metadata') assert.deepEqual(result.body, metadataErrorBody('PAYLOAD_TOO_LARGE'))
            else assert.equal(result.body.code, 'PAYLOAD_TOO_LARGE')
          }
          if (scenario.expected === 400 || scenario.expected === 413) {
            assert.deepEqual({ targetFetches, databaseAccesses, authCalls }, before)
          }
          if (endpoint.name === 'metadata' && scenario.expected === 200) {
            assert.equal(result.body.data?.title, 'H3 & QA')
            assert.equal(targetFetches - before.targetFetches, 1)
          }
        })
      }
      await t.test(`${endpoint.name} / interrupted upload settles without side effects`, { timeout: 4000 }, async () => {
        const before = { targetFetches, databaseAccesses, authCalls }
        const finished = Promise.withResolvers<undefined>()
        completedRequest = () => finished.resolve(undefined)
        const accepted = once(server, 'request')
        const request = http.request({
          host: '127.0.0.1',
          port: address.port,
          path: endpoint.path,
          method: 'POST',
          headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' },
        })
        request.on('error', () => {})
        request.write('{"unfinished":')
        await accepted
        request.destroy()
        try {
          await finished.promise
          assert.deepEqual({ targetFetches, databaseAccesses, authCalls }, before)
        } finally {
          completedRequest = undefined
        }
      })
    }
    await t.test('invalid metadata URL stays 400', async () => {
      const before = targetFetches
      const result = await sendHttp(address.port, '/api/metadata/extract', Buffer.from('{"url":"bad-url"}'), 'length')
      assert.equal(result.status, 400)
      assert.deepEqual(result.body, metadataErrorBody('INVALID_URL'))
      assert.equal(targetFetches, before)
    })
  } finally {
    globalThis.fetch = originalFetch
    clerkHook.deregister()
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
