import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { REVIEW_BODY_MAX, SUBMISSION_BODY_MAX } from '../../shared/submissions.ts'
import { DirectoryError } from '../utils/directory-error.ts'
import { readLimitedJson } from '../utils/request-guards.ts'

const encoder = new TextEncoder()

interface WriteEvent {
  headers: Record<string, string | undefined>
  web: { request: Request }
  context: { cloudflare?: { env?: Record<string, unknown> } }
  status: number
}

function installWriteGlobals() {
  const globalScope = globalThis as unknown as {
    defineEventHandler?: (handler: (event: WriteEvent) => Promise<unknown>) => (event: WriteEvent) => Promise<unknown>
    getRequestHeader?: (event: WriteEvent, name: string) => string | undefined
    getRequestHost?: () => string
    getRequestIP?: () => string
    getRouterParam?: () => string
    setResponseHeader?: () => void
    setResponseStatus?: (event: WriteEvent, status: number) => void
  }
  globalScope.defineEventHandler = handler => handler
  globalScope.getRequestHeader = (event, name) => event.headers[name.toLowerCase()]
  globalScope.getRequestHost = () => 'building.pub'
  globalScope.getRequestIP = () => '203.0.113.10'
  globalScope.getRouterParam = () => '11111111-1111-4111-8111-111111111111'
  globalScope.setResponseHeader = () => {}
  globalScope.setResponseStatus = (event, status) => {
    event.status = status
  }
}

function writeEvent(body: BodyInit, headers: Record<string, string | undefined> = {}): WriteEvent {
  return {
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    web: {
      request: new Request('https://building.pub/api/submissions', {
        method: 'POST',
        body,
        duplex: 'half',
      } as RequestInit),
    },
    context: {},
    status: 200,
  }
}

function chunked(bytes: Uint8Array, chunkSize: number) {
  let offset = 0
  let pulls = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1
      if (offset >= bytes.byteLength) {
        controller.close()
        return
      }
      const end = Math.min(offset + chunkSize, bytes.byteLength)
      controller.enqueue(bytes.subarray(offset, end))
      offset = end
    },
  })
  return {
    stream,
    stats: () => ({ pulls, offset }),
  }
}

test('admin review routes read a capped json body before any review write', () => {
  const directory = path.dirname(fileURLToPath(import.meta.url))
  for (const file of [
    path.join(directory, 'admin/submissions/[id]/approve.post.ts'),
    path.join(directory, 'admin/submissions/[id]/reject.post.ts'),
  ]) {
    const source = readFileSync(file, 'utf8')
    assert.match(source, /readLimitedJson\(event, REVIEW_BODY_MAX\)/)
    assert.doesNotMatch(source, /readBody\(/)
    assert.doesNotMatch(source, /JSON\.stringify\(body\)/)
    assert.doesNotMatch(source, /assertParsedBodyLimit/)
  }
})

test('review body limits reject malformed json and bodies whose utf-8 size exceeds the cap', async () => {
  const globalScope = globalThis as unknown as {
    getRequestHeader?: (event: { headers: Record<string, string | undefined> }, name: string) => string | undefined
  }
  globalScope.getRequestHeader = (event, name) => event.headers[name]

  const malformed = {
    headers: { 'content-type': 'application/json' },
    web: { request: { body: new Blob(['{"name"']).stream() } },
  }
  await assert.rejects(
    () => readLimitedJson(malformed as never, REVIEW_BODY_MAX),
    (error: unknown) => error instanceof DirectoryError && error.code === 'INVALID_BODY',
  )

  const reviewEmoji = JSON.stringify({ name: '😀'.repeat(6000) })
  const reviewBytes = encoder.encode(reviewEmoji)
  assert.ok(reviewBytes.byteLength > REVIEW_BODY_MAX)
  assert.ok(JSON.stringify(JSON.parse(reviewEmoji)).length <= REVIEW_BODY_MAX)
  const tooLarge = {
    headers: {},
    web: { request: { body: new Blob([reviewBytes]).stream() } },
  }
  await assert.rejects(
    () => readLimitedJson(tooLarge as never, REVIEW_BODY_MAX),
    (error: unknown) => error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE',
  )
})

test('submission writes cap bytes without content-length and reject malformed json', async () => {
  installWriteGlobals()
  const { default: submit } = await import('./submissions/index.post.ts')

  const malformed = writeEvent('{')
  const malformedResult = await submit(malformed as never) as { success: false, code: string }
  assert.equal(malformed.status, 400)
  assert.equal(malformedResult.code, 'INVALID_BODY')

  const pad = JSON.stringify({ projectUrl: 'https://building.pub/item', pad: 'a'.repeat(100_000) })
  const padBytes = encoder.encode(pad)
  assert.ok(padBytes.byteLength > SUBMISSION_BODY_MAX)
  const padded = chunked(padBytes, 1024)
  const paddedEvent = writeEvent(padded.stream)
  const paddedResult = await submit(paddedEvent as never) as { success: false, code: string }
  assert.equal(paddedEvent.status, 413)
  assert.equal(paddedResult.code, 'PAYLOAD_TOO_LARGE')
  assert.ok(padded.stats().offset < padBytes.byteLength)

  const emoji = JSON.stringify({ projectUrl: 'https://building.pub/item', extra: '😀'.repeat(3000) })
  const emojiBytes = encoder.encode(emoji)
  assert.ok(emojiBytes.byteLength > SUBMISSION_BODY_MAX)
  assert.ok(JSON.stringify(JSON.parse(emoji)).length <= SUBMISSION_BODY_MAX)
  const emojiEvent = writeEvent(emojiBytes)
  const emojiResult = await submit(emojiEvent as never) as { success: false, code: string }
  assert.equal(emojiEvent.status, 413)
  assert.equal(emojiResult.code, 'PAYLOAD_TOO_LARGE')

  const declared = writeEvent('{"projectUrl":"https://building.pub/item"}', { 'content-length': String(SUBMISSION_BODY_MAX + 1) })
  const declaredResult = await submit(declared as never) as { success: false, code: string }
  assert.equal(declared.status, 413)
  assert.equal(declaredResult.code, 'PAYLOAD_TOO_LARGE')

  const allowed = writeEvent(JSON.stringify({ projectUrl: 'https://building.pub/item', adultTermsAccepted: true }))
  const allowedResult = await submit(allowed as never) as { success: false, code: string }
  assert.equal(allowed.status, 503)
  assert.equal(allowedResult.code, 'SERVICE_UNAVAILABLE')
})
