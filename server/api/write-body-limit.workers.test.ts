import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { metadataErrorBody } from '../utils/metadata/errors.ts'

const root = fileURLToPath(new URL('../..', import.meta.url))
const requireFromWrangler = createRequire(realpathSync(new URL('../../node_modules/wrangler/package.json', import.meta.url)))

async function loadBuiltWorker(outboundService: () => Promise<Response>) {
  const esbuild = requireFromWrangler('esbuild') as {
    build: (options: Record<string, unknown>) => Promise<{ outputFiles: Array<{ text: string }> }>
  }
  const bundled = await esbuild.build({
    stdin: {
      contents: `
        import app from './.output/server/index.mjs'
        export default {
          async fetch(request, env, ctx) {
            env = { ...env }
            const mode = request.headers.get('x-test-limiter') || 'allow'
            if (mode === 'missing') delete env.METADATA_RATE_LIMITER
            else if (mode === 'invalid') env.METADATA_RATE_LIMITER = {}
            else env.METADATA_RATE_LIMITER = {
              async limit() {
                if (mode === 'throw') throw new Error('PRIVATE_LIMITER_FAILURE')
                return { success: mode !== 'deny' }
              },
            }
            env.APP_ENVIRONMENT = request.headers.get('x-test-environment') || 'production'
            let databaseCalls = 0
            if (request.headers.has('x-test-forbid-writes')) {
              env.DB = {
                prepare() { databaseCalls++; throw new Error('PRIVATE_DATABASE_WRITE') },
                batch() { databaseCalls++; throw new Error('PRIVATE_DATABASE_WRITE') },
              }
            }
            let produced = 0
            let cancelled = false
            const headers = new Headers(request.headers)
            const declared = headers.get('x-test-length')
            headers.delete('content-length')
            if (declared && declared !== 'missing') headers.set('content-length', declared)
            const bytes = new Uint8Array(await request.arrayBuffer())
            const interrupted = headers.has('x-test-interrupted')
            const body = new ReadableStream({
              pull(controller) {
                if (interrupted && produced > 0) {
                  controller.error(new Error('PRIVATE_STREAM_FAILURE'))
                  return
                }
                if (produced === bytes.length) controller.close()
                else {
                  const end = Math.min(produced + 257, bytes.length)
                  controller.enqueue(bytes.subarray(produced, end))
                  produced = end
                }
              },
              cancel() { cancelled = true },
            }, { highWaterMark: 0 })
            request = new Request(request, { headers, body })
            const response = await app.fetch(request, env, ctx)
            const resultHeaders = new Headers(response.headers)
            resultHeaders.set('x-test-produced', String(produced))
            resultHeaders.set('x-test-cancelled', String(cancelled))
            resultHeaders.set('x-test-database-calls', String(databaseCalls))
            return new Response(response.body, { status: response.status, headers: resultHeaders })
          },
        }
      `,
      resolveDir: root,
      sourcefile: 'built-worker-body-regression.ts',
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: ['node:*', 'cloudflare:*'],
    write: false,
    logLevel: 'silent',
  })
  const script = bundled.outputFiles[0]?.text
  assert.ok(script)
  const { Miniflare } = await import(requireFromWrangler.resolve('miniflare')) as {
    Miniflare: new (options: Record<string, unknown>) => {
      dispatchFetch: (url: string, init?: RequestInit) => Promise<Response>
      dispose: () => Promise<void>
    }
  }
  const runtimeBindings: Record<string, string> = {}
  for (const key of ['NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'NUXT_CLERK_SECRET_KEY']) {
    const value = process.env[key]
    if (value) runtimeBindings[key] = value
  }
  return new Miniflare({
    cf: false,
    modules: true,
    script,
    compatibilityDate: '2026-07-28',
    compatibilityFlags: ['nodejs_compat'],
    bindings: runtimeBindings,
    outboundService,
  })
}

function paddedJson(base: Record<string, string | boolean>, size: number): string {
  const overhead = Buffer.byteLength(JSON.stringify({ ...base, pad: '' }))
  const body = JSON.stringify({ ...base, pad: 'a'.repeat(size - overhead) })
  assert.equal(Buffer.byteLength(body), size)
  return body
}

// Run after pnpm build so this checks the current production bundle.
test('built workerd preserves write guards and the fail-closed metadata limiter', { timeout: 60_000 }, async (t) => {
  let outboundFetches = 0
  const worker = await loadBuiltWorker(async () => {
    outboundFetches += 1
    return new Response('<title>Worker &amp; integration</title>', { headers: { 'content-type': 'text/html' } })
  })
  const endpoints: Array<{ name: string, path: string, max: number, allowed: number, base: Record<string, string | boolean> }> = [
    { name: 'metadata', path: '/api/metadata/extract', max: 8192, allowed: 200, base: { url: 'https://example.com' } },
    { name: 'submission', path: '/api/submissions', max: 8192, allowed: 503, base: { projectUrl: 'https://example.com', adultTermsAccepted: true } },
    { name: 'approve', path: '/api/admin/submissions/11111111-1111-4111-8111-111111111111/approve', max: 16384, allowed: 401, base: {} },
    { name: 'reject', path: '/api/admin/submissions/11111111-1111-4111-8111-111111111111/reject', max: 16384, allowed: 401, base: {} },
  ]
  try {
    for (const endpoint of endpoints) {
      const unicode = { ...endpoint.base, note: '中文😀' }
      const cases = [
        { name: 'normal', body: JSON.stringify(endpoint.base), expected: endpoint.allowed },
        { name: 'exact limit', body: paddedJson(endpoint.base, endpoint.max), expected: endpoint.allowed },
        { name: 'unicode normal', body: JSON.stringify(unicode), expected: endpoint.allowed },
        { name: 'unicode exact limit', body: paddedJson(unicode, endpoint.max), expected: endpoint.allowed },
        { name: 'one byte over', body: paddedJson(endpoint.base, endpoint.max + 1), expected: 413 },
        { name: 'multiple times over', body: paddedJson(endpoint.base, endpoint.max * 8), expected: 413 },
        { name: 'unicode one byte over', body: paddedJson(unicode, endpoint.max + 1), expected: 413 },
        { name: 'emoji over', body: JSON.stringify({ ...endpoint.base, pad: '😀'.repeat(endpoint.max / 2) }), expected: 413 },
        { name: 'empty', body: '', expected: 400 },
        { name: 'malformed JSON', body: '{', expected: 400 },
      ]
      for (const scenario of cases) {
        const lengths = ['missing', String(Buffer.byteLength(scenario.body))]
        if (scenario.expected === 413) lengths.push('10')
        for (const length of lengths) {
          await t.test(`${endpoint.name} / ${scenario.name} / length ${length}`, async () => {
            const rejected = scenario.expected === 400 || scenario.expected === 413
            const before = outboundFetches
            const response = await worker.dispatchFetch(`https://building.pub${endpoint.path}`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-test-length': length,
                ...(rejected ? { 'x-test-forbid-writes': '1' } : {}),
              },
              body: scenario.body,
            })
            const body = await response.json() as { success: boolean, code?: string }
            assert.equal(response.status, scenario.expected)
            assert.equal(response.headers.get('x-test-database-calls'), '0')
            if (rejected) {
              assert.equal(outboundFetches, before)
              assert.equal(body.success, false)
            }
            if (scenario.expected === 413) {
              if (endpoint.name === 'metadata') assert.deepEqual(body, metadataErrorBody('PAYLOAD_TOO_LARGE'))
              else assert.equal(body.code, 'PAYLOAD_TOO_LARGE')
              assert.equal(response.headers.get('x-test-cancelled'), 'true')
              if (scenario.name === 'multiple times over') {
                assert.ok(Number(response.headers.get('x-test-produced')) <= endpoint.max + 257)
                assert.ok(Number(response.headers.get('x-test-produced')) < Buffer.byteLength(scenario.body))
              }
              if (length === String(Buffer.byteLength(scenario.body))) assert.equal(response.headers.get('x-test-produced'), '0')
            }
          })
        }
      }
      await t.test(`${endpoint.name} / declared oversized body is cancelled before reading`, async () => {
        const before = outboundFetches
        const response = await worker.dispatchFetch(`https://building.pub${endpoint.path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-test-length': String(endpoint.max + 1),
            'x-test-forbid-writes': '1',
          },
          body: JSON.stringify(endpoint.base),
        })
        assert.equal(response.status, 413)
        if (endpoint.name === 'metadata') assert.deepEqual(await response.json(), metadataErrorBody('PAYLOAD_TOO_LARGE'))
        else assert.equal((await response.json() as { code: string }).code, 'PAYLOAD_TOO_LARGE')
        assert.equal(response.headers.get('x-test-produced'), '0')
        assert.equal(response.headers.get('x-test-cancelled'), 'true')
        assert.equal(response.headers.get('x-test-database-calls'), '0')
        assert.equal(outboundFetches, before)
      })
      await t.test(`${endpoint.name} / interrupted native request stream`, async () => {
        const before = outboundFetches
        const response = await worker.dispatchFetch(`https://building.pub${endpoint.path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-test-interrupted': '1', 'x-test-forbid-writes': '1' },
          body: paddedJson(endpoint.base, 1024),
        })
        const body = await response.text()
        assert.equal(response.status, endpoint.name === 'metadata' ? 422 : 500)
        assert.equal(response.headers.get('x-test-database-calls'), '0')
        assert.equal(outboundFetches, before)
        assert.doesNotMatch(body, /PRIVATE_|stack/)
      })
    }
    for (const mode of ['missing', 'invalid', 'deny', 'throw']) {
      for (const environment of ['production', 'development']) {
        await t.test(`limiter ${mode} / ${environment}`, async () => {
          const before = outboundFetches
          const response = await worker.dispatchFetch('https://building.pub/api/metadata/extract', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-test-limiter': mode,
              'x-test-environment': environment,
              'x-test-forbid-writes': '1',
            },
            body: '{"url":"https://example.com"}',
          })
          assert.equal(response.status, mode === 'deny' ? 429 : 503)
          assert.deepEqual(await response.json(), metadataErrorBody(mode === 'deny' ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE'))
          assert.equal(response.headers.get('x-test-produced'), '0')
          assert.equal(response.headers.get('x-test-database-calls'), '0')
          assert.equal(outboundFetches, before)
        })
      }
    }
  } finally {
    await worker.dispose()
  }
})
