import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DirectoryError } from './directory-error.ts'
import { parseJsonBytes, readLimitedJson, readStreamLimited } from './request-guards.ts'

const encoder = new TextEncoder()

test('json bytes reject empty, invalid utf-8, and malformed json', () => {
  assert.throws(() => parseJsonBytes(new Uint8Array()), (error: unknown) => error instanceof DirectoryError && error.code === 'INVALID_BODY')
  assert.throws(() => parseJsonBytes(new Uint8Array([0xff, 0xfe])), (error: unknown) => error instanceof DirectoryError && error.code === 'INVALID_BODY')
  assert.throws(() => parseJsonBytes(encoder.encode('{')), (error: unknown) => error instanceof DirectoryError && error.code === 'INVALID_BODY')
  assert.deepEqual(parseJsonBytes(encoder.encode('{"ok":true}')), { ok: true })
})

test('the byte cap stops a stream before the rest of the body is read', async () => {
  let produced = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (produced >= 100_000) {
        controller.close()
        return
      }
      controller.enqueue(new Uint8Array(1024))
      produced += 1024
    },
  })

  await assert.rejects(
    () => readStreamLimited(stream, 8192),
    (error: unknown) => error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE',
  )
  assert.ok(produced < 20_000)
})

test('utf-16 length can hide a body that is over the byte limit', async () => {
  const raw = JSON.stringify({ url: 'https://example.com', extra: '😀'.repeat(3000) })
  const bytes = encoder.encode(raw)
  assert.ok(bytes.byteLength > 8192)
  assert.ok(JSON.stringify(JSON.parse(raw)).length <= 8192)

  let offset = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close()
        return
      }
      const end = Math.min(offset + 512, bytes.byteLength)
      controller.enqueue(bytes.subarray(offset, end))
      offset = end
    },
  })
  await assert.rejects(
    () => readStreamLimited(stream, 8192),
    (error: unknown) => error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE',
  )
  assert.ok(offset < bytes.byteLength)
})

test('declared content-length is enforced before the stream is read', async () => {
  const globalScope = globalThis as unknown as {
    getRequestHeader?: (event: { headers: Record<string, string | undefined> }, name: string) => string | undefined
  }
  globalScope.getRequestHeader = (event, name) => event.headers[name]
  let readers = 0
  const stream = {
    getReader() {
      readers += 1
      return {
        async read() {
          return { done: true, value: undefined }
        },
        async cancel() {},
      }
    },
  }
  const event = {
    headers: { 'content-length': '9000' },
    web: { request: { body: stream } },
  }

  await assert.rejects(
    () => readLimitedJson(event as never, 8192),
    (error: unknown) => error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE',
  )
  assert.equal(readers, 0)
})

test('H3 and Nitro supplied streams bypass the raw-body buffer and simulated Node iterator', async () => {
  const globalScope = globalThis as unknown as {
    getRequestHeader?: (event: { headers: Record<string, string | undefined> }, name: string) => string | undefined
    getRequestWebStream?: () => never
  }
  globalScope.getRequestHeader = (event, name) => event.headers[name]
  globalScope.getRequestWebStream = () => {
    throw new Error('The raw-body adapter must not buffer a supplied stream')
  }
  for (const carrier of ['h3', 'nitro']) {
    const stream = new Blob(['{"ok":"中文😀"}']).stream()
    const event = {
      headers: {},
      ...(carrier === 'h3' ? { _requestBody: stream } : {}),
      node: {
        req: {
          __unenv__: {},
          body: carrier === 'nitro' ? stream : undefined,
          iterator() {
            throw new Error('The simulated iterator must not be called')
          },
        },
      },
    }
    assert.deepEqual(await readLimitedJson(event as never, 8192), { ok: '中文😀' })
    assert.equal(stream.locked, false)
  }
})

test('Nitro stream cancellation stops an oversized body without buffering its remainder', async () => {
  const globalScope = globalThis as unknown as {
    getRequestHeader?: (event: { headers: Record<string, string | undefined> }, name: string) => string | undefined
  }
  globalScope.getRequestHeader = (event, name) => event.headers[name]
  let produced = 0
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(512))
      produced += 512
    },
    cancel() {
      cancelled = true
    },
  }, { highWaterMark: 0 })
  const event = { headers: {}, node: { req: { __unenv__: {}, body: stream } } }
  await assert.rejects(
    () => readLimitedJson(event as never, 8192),
    (error: unknown) => error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE',
  )
  assert.equal(produced, 8192 + 512)
  assert.equal(cancelled, true)
  assert.equal(stream.locked, false)
})
