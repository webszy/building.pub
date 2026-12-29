import { assessCookieWrite } from '../../shared/request-guard'
import { DirectoryError } from './directory-error'

type ServerEvent = Parameters<typeof getRequestURL>[0]

export function assertJsonWrite(event: ServerEvent) {
  const decision = assessCookieWrite({
    contentType: getRequestHeader(event, 'content-type') ?? null,
    origin: getRequestHeader(event, 'origin') ?? null,
    fetchSite: getRequestHeader(event, 'sec-fetch-site') ?? null,
    requestHost: getRequestHost(event, { xForwardedHost: true }),
  })
  if (decision === 'invalid_body') throw new DirectoryError('INVALID_BODY')
  if (decision === 'forbidden') throw new DirectoryError('FORBIDDEN')
}

export async function readStreamLimited(
  stream: ReadableStream<Uint8Array> | null | undefined,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!stream) return new Uint8Array()
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      if (received + value.byteLength > maxBytes) throw new DirectoryError('PAYLOAD_TOO_LARGE')
      chunks.push(value)
      received += value.byteLength
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // The reader is already closed.
    }
    reader.releaseLock()
  }

  const bytes = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export function parseJsonBytes(bytes: Uint8Array): unknown {
  if (bytes.byteLength === 0) throw new DirectoryError('INVALID_BODY')
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new DirectoryError('INVALID_BODY')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new DirectoryError('INVALID_BODY')
  }
}

export async function readLimitedJson(event: ServerEvent, maxBytes: number): Promise<unknown> {
  const declared = getRequestHeader(event, 'content-length')
  if (declared != null && declared !== '') {
    if (!/^\d+$/.test(declared)) {
      await stopRequestBody(event)
      throw new DirectoryError('PAYLOAD_TOO_LARGE')
    }
    const length = Number(declared)
    if (!Number.isSafeInteger(length) || length > maxBytes) {
      await stopRequestBody(event)
      throw new DirectoryError('PAYLOAD_TOO_LARGE')
    }
  }

  try {
    const bytes = await readStreamLimited(incomingBodyStream(event), maxBytes)
    return parseJsonBytes(bytes)
  } catch (error) {
    if (error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE') await stopRequestBody(event)
    throw error
  }
}

function incomingBodyStream(event: ServerEvent): ReadableStream<Uint8Array> | null {
  const supplied = suppliedBodyStream(event)
  if (supplied !== undefined) return supplied
  const request = event.node.req
  if (!('__unenv__' in request) && typeof request.iterator === 'function') {
    // H3 1.x's Node-to-Web adapter has no cancellation hook. Returning this
    // iterator instead leaves the socket alive long enough to send the 413.
    const iterator = request.iterator({ destroyOnReturn: false })
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { done, value } = await iterator.next()
        if (done) controller.close()
        else controller.enqueue(value)
      },
      async cancel() {
        await iterator.return?.()
      },
    }, { highWaterMark: 0 })
  }
  return getRequestWebStream(event) ?? null
}

function suppliedBodyStream(event: ServerEvent): ReadableStream<Uint8Array> | null | undefined {
  if (event.web?.request) return event.web.request.body
  if (event._requestBody instanceof ReadableStream) return event._requestBody
  const request = event.node.req
  // Nitro's Worker adapter carries the native stream on a simulated Node
  // request. H3's raw-body adapter would otherwise buffer it in full.
  if ('body' in request && request.body instanceof ReadableStream) return request.body
}

async function stopRequestBody(event: ServerEvent): Promise<void> {
  const body = suppliedBodyStream(event)
  if (body !== undefined) {
    if (body && !body.locked && typeof body.cancel === 'function') {
      try {
        await body.cancel()
      } catch {
        // The transport may already have closed the body.
      }
    }
    return
  }

  const { req, res } = event.node
  req.pause()
  // Node closes the connection after flushing the response. Destroying the
  // request here would also destroy its socket before the client reads JSON.
  res.shouldKeepAlive = false
  res.setHeader('connection', 'close')
}

export async function submissionBucketKey(event: ServerEvent): Promise<string> {
  // Only the native Worker request carries an edge-supplied address. Node uses the socket.
  const headerIp = event.context.cloudflare?.request?.headers.get('cf-connecting-ip')
  const ip = headerIp || getRequestIP(event) || 'unknown'
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`building.pub:submission:${ip}`),
  )
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
