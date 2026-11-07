import { MetadataError } from '../utils/metadata/errors'
import { buildWebsiteMetadata, parseMetadataHtml, type WebsiteMetadata } from '../utils/metadata/parser'
import { assertFetchTarget } from '../utils/metadata/url'

export const METADATA_FETCH_TIMEOUT_MS = 8_000
export const METADATA_HTML_BYTE_LIMIT = 512 * 1024
export const METADATA_MAX_REDIRECTS = 3
export const METADATA_REQUEST_BODY_MAX_BYTES = 8 * 1024

const USER_AGENT = 'building.pub-metadata/0 (+https://building.pub)'
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export interface MetadataFetchOptions {
  fetch?: typeof fetch
  timeoutMs?: number
  htmlByteLimit?: number
}

export interface MetadataRateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export async function enforceMetadataRateLimit(
  limiter: MetadataRateLimiter | null,
  key: string,
): Promise<void> {
  if (!limiter || typeof limiter.limit !== 'function') {
    console.error('[api/metadata/extract] rate limit check failed')
    throw new MetadataError('SERVICE_UNAVAILABLE')
  }

  try {
    if ((await limiter.limit({ key })).success !== true) throw new MetadataError('RATE_LIMITED')
  } catch (error) {
    if (error instanceof MetadataError) throw error
    console.error('[api/metadata/extract] rate limit check failed')
    throw new MetadataError('SERVICE_UNAVAILABLE')
  }
}

export function parseMetadataRequestBody(body: unknown): string {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new MetadataError('INVALID_URL')
  }
  const url = (body as { url?: unknown }).url
  if (typeof url !== 'string') throw new MetadataError('INVALID_URL')
  return url
}

export async function extractWebsiteMetadata(
  input: string,
  options: MetadataFetchOptions = {},
): Promise<WebsiteMetadata> {
  const inputUrl = input.trim()
  let current = assertFetchTarget(inputUrl)
  const fetchImpl = options.fetch ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? METADATA_FETCH_TIMEOUT_MS
  const htmlByteLimit = options.htmlByteLimit ?? METADATA_HTML_BYTE_LIMIT
  const signal = AbortSignal.timeout(timeoutMs)

  for (let followed = 0; ; followed += 1) {
    if (signal.aborted) throw new MetadataError('FETCH_TIMEOUT')

    let response: Response
    try {
      response = await fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: {
          accept: 'text/html,application/xhtml+xml;q=0.9',
          'user-agent': USER_AGENT,
        },
        signal,
      })
    } catch (error) {
      if (isTimeoutError(error, signal)) throw new MetadataError('FETCH_TIMEOUT')
      throw new MetadataError('FETCH_FAILED')
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      if (followed >= METADATA_MAX_REDIRECTS) {
        await discardBody(response)
        throw new MetadataError('FETCH_FAILED')
      }
      const location = response.headers.get('location')
      await discardBody(response)
      const next = resolveRedirect(current, location)
      if (current.protocol === 'https:' && next.protocol === 'http:') {
        throw new MetadataError('BLOCKED_URL')
      }
      current = next
      continue
    }

    if (response.status < 200 || response.status >= 300) {
      await discardBody(response)
      throw new MetadataError('FETCH_FAILED')
    }

    const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (mediaType !== 'text/html' && mediaType !== 'application/xhtml+xml') {
      await discardBody(response)
      throw new MetadataError('UNSUPPORTED_CONTENT')
    }

    const html = await readHtmlLimited(response, htmlByteLimit, signal)
    const collected = await parseMetadataHtml(html)
    return buildWebsiteMetadata(inputUrl, current.href, collected)
  }
}

function resolveRedirect(current: URL, location: string | null): URL {
  if (location === null || location.trim().length === 0) throw new MetadataError('FETCH_FAILED')
  let resolved: URL
  try {
    resolved = new URL(location.trim(), current)
  } catch {
    throw new MetadataError('FETCH_FAILED')
  }
  return assertFetchTarget(resolved.href)
}

async function readHtmlLimited(response: Response, limit: number, signal: AbortSignal): Promise<string> {
  const body = response.body
  if (!body) return ''

  const reader = body.getReader()
  const onAbort = () => {
    void reader.cancel().catch(() => undefined)
  }
  signal.addEventListener('abort', onAbort, { once: true })

  const chunks: Uint8Array[] = []
  let received = 0
  try {
    while (received < limit) {
      if (signal.aborted) throw new MetadataError('FETCH_TIMEOUT')
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      const room = limit - received
      if (value.byteLength > room) {
        chunks.push(value.subarray(0, room))
        received += room
        break
      }
      chunks.push(value)
      received += value.byteLength
    }
  } catch (error) {
    if (error instanceof MetadataError) throw error
    if (signal.aborted || isTimeoutError(error, signal)) throw new MetadataError('FETCH_TIMEOUT')
    throw new MetadataError('FETCH_FAILED')
  } finally {
    signal.removeEventListener('abort', onAbort)
    try {
      await reader.cancel()
    } catch {
      // The reader is already closed.
    }
  }

  const bytes = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel()
  } catch {
    // The body is already closed.
  }
}

function isTimeoutError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true
  if (!error || typeof error !== 'object') return false
  const name = (error as { name?: unknown }).name
  return name === 'TimeoutError' || name === 'AbortError'
}
