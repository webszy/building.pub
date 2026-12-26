import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MetadataError, metadataErrorBody, METADATA_ERROR_STATUS } from '../utils/metadata/errors.ts'
import { buildWebsiteMetadata, createMetadataCollector, parseMetadataHtml } from '../utils/metadata/parser.ts'
import { checkFetchUrl, toPublicHttpUrl } from '../utils/metadata/url.ts'
import {
  enforceMetadataRateLimit,
  extractWebsiteMetadata,
  parseMetadataRequestBody,
  METADATA_HTML_BYTE_LIMIT,
} from './metadata.ts'

const encoder = new TextEncoder()

function htmlResponse(html: string, init: { status?: number, contentType?: string } = {}) {
  const headers = new Headers()
  if (init.contentType !== undefined) headers.set('content-type', init.contentType)
  else headers.set('content-type', 'text/html; charset=utf-8')
  return new Response(html, { status: init.status ?? 200, headers })
}

function pageFetch(html: string) {
  return async () => htmlResponse(html)
}

async function metadataErrorCode(input: string, fetchImpl: typeof fetch): Promise<string> {
  try {
    await extractWebsiteMetadata(input, { fetch: fetchImpl })
  } catch (error) {
    assert.ok(error instanceof MetadataError)
    return error.code
  }
  assert.fail('expected MetadataError')
}

test('standard open graph metadata fills normalized fields and raw tags', async () => {
  const html = `
    <html><head>
      <title>Ignored Title</title>
      <meta property="og:title" content="Example Product">
      <meta property="og:description" content="A useful developer tool.">
      <meta property="og:image" content="https://example.com/og.png">
      <meta property="og:site_name" content="Example">
      <meta property="og:url" content="https://example.com/product">
      <meta property="og:type" content="website">
      <link rel="canonical" href="https://example.com/">
      <link rel="icon" href="https://example.com/favicon.ico">
    </head></html>`
  const data = await extractWebsiteMetadata('https://example.com', { fetch: pageFetch(html) })

  assert.equal(data.inputUrl, 'https://example.com')
  assert.equal(data.finalUrl, 'https://example.com/')
  assert.equal(data.title, 'Example Product')
  assert.equal(data.description, 'A useful developer tool.')
  assert.equal(data.siteName, 'Example')
  assert.equal(data.imageUrl, 'https://example.com/og.png')
  assert.equal(data.faviconUrl, 'https://example.com/favicon.ico')
  assert.equal(data.canonicalUrl, 'https://example.com/')
  assert.deepEqual(data.og, {
    title: 'Example Product',
    description: 'A useful developer tool.',
    image: 'https://example.com/og.png',
    siteName: 'Example',
    url: 'https://example.com/product',
    type: 'website',
  })
})

test('html title and meta description are used when open graph is absent', async () => {
  const html = '<html><head><title>Plain Page</title><meta name="description" content="Only a description."></head></html>'
  const data = await extractWebsiteMetadata('https://example.com/plain', { fetch: pageFetch(html) })
  assert.equal(data.title, 'Plain Page')
  assert.equal(data.description, 'Only a description.')
  assert.equal(data.imageUrl, null)
  assert.equal(data.og.title, null)
  assert.equal(data.siteName, null)
})

test('twitter card fills title, description, and image', async () => {
  const html = `
    <meta name="twitter:title" content="Twitter Title">
    <meta name="twitter:description" content="Twitter description">
    <meta name="twitter:image" content="https://cdn.example.com/card.png">`
  const data = await extractWebsiteMetadata('https://example.com/card', { fetch: pageFetch(html) })
  assert.equal(data.title, 'Twitter Title')
  assert.equal(data.description, 'Twitter description')
  assert.equal(data.imageUrl, 'https://cdn.example.com/card.png')
  assert.deepEqual(data.twitter, {
    title: 'Twitter Title',
    description: 'Twitter description',
    image: 'https://cdn.example.com/card.png',
  })
})

test('open graph wins over html title, meta description, and twitter', async () => {
  const html = `
    <title>HTML Title</title>
    <meta name="description" content="Meta description">
    <meta name="twitter:title" content="Twitter Title">
    <meta name="twitter:description" content="Twitter description">
    <meta property="og:title" content="OG Title">
    <meta property="og:description" content="OG description">
    <meta name="application-name" content="App Name">
    <meta property="og:site_name" content="OG Site">`
  const data = await extractWebsiteMetadata('https://example.com', { fetch: pageFetch(html) })
  assert.equal(data.title, 'OG Title')
  assert.equal(data.description, 'OG description')
  assert.equal(data.siteName, 'OG Site')
})

test('application-name is the site name fallback', async () => {
  const html = '<meta name="application-name" content="Fallback App">'
  const data = await extractWebsiteMetadata('https://example.com', { fetch: pageFetch(html) })
  assert.equal(data.siteName, 'Fallback App')
  assert.equal(data.og.siteName, null)
})

test('relative open graph image and favicon resolve against the final page', async () => {
  const html = `
    <meta property="og:image" content="/images/og.png">
    <link rel="shortcut icon" href="icons/shortcut.ico">
    <link rel="icon" href="/favicon.png">
    <link rel="apple-touch-icon" href="/apple.png">`
  const data = await extractWebsiteMetadata('https://example.com/docs/page', { fetch: pageFetch(html) })
  assert.equal(data.imageUrl, 'https://example.com/images/og.png')
  assert.equal(data.og.image, 'https://example.com/images/og.png')
  assert.equal(data.faviconUrl, 'https://example.com/favicon.png')
})

test('shortcut icon and apple touch icon are fallbacks, and a missing icon stays unverified', async () => {
  const shortcut = await extractWebsiteMetadata('https://example.com/docs/page', {
    fetch: pageFetch('<link rel="shortcut icon" href="../shortcut.ico"><link rel="apple-touch-icon" href="/apple.png">'),
  })
  assert.equal(shortcut.faviconUrl, 'https://example.com/shortcut.ico')

  const apple = await extractWebsiteMetadata('https://example.com/docs/page', {
    fetch: pageFetch('<link rel="apple-touch-icon" href="apple.png">'),
  })
  assert.equal(apple.faviconUrl, 'https://example.com/docs/apple.png')

  const missing = await extractWebsiteMetadata('https://example.com/docs/page', {
    fetch: pageFetch('<html><head></head><body>No metadata</body></html>'),
  })
  assert.equal(missing.title, null)
  assert.equal(missing.description, null)
  assert.equal(missing.imageUrl, null)
  assert.equal(missing.canonicalUrl, null)
  assert.equal(missing.faviconUrl, 'https://example.com/favicon.ico')
})

test('unsafe resource urls are dropped instead of invented', async () => {
  const html = `
    <meta property="og:image" content="javascript:alert(1)">
    <link rel="icon" href="data:image/png;base64,abc">
    <link rel="canonical" href="http://127.0.0.1/secret">`
  const data = await extractWebsiteMetadata('https://example.com', { fetch: pageFetch(html) })
  assert.equal(data.imageUrl, null)
  assert.equal(data.canonicalUrl, null)
  assert.equal(data.faviconUrl, 'https://example.com/favicon.ico')
})

test('segmented html rewriter title chunks are joined and whitespace is collapsed', async () => {
  const collector = createMetadataCollector()
  collector.title.element()
  collector.title.text({ text: 'Hello \n' })
  collector.title.text({ text: '  World' })
  const data = buildWebsiteMetadata('https://example.com', 'https://example.com/', collector.collected())
  assert.equal(data.title, 'Hello World')

  class ChunkRewriter {
    private title: { element?: () => void, text?: (chunk: { text: string }) => void } | null = null

    on(selector: string, handler: { element?: () => void, text?: (chunk: { text: string }) => void }) {
      if (selector === 'title') this.title = handler
      return this
    }

    transform() {
      const title = this.title
      return {
        async arrayBuffer() {
          title?.element?.()
          title?.text?.({ text: 'Split ' })
          title?.text?.({ text: 'Title' })
          return new ArrayBuffer(0)
        },
      }
    }
  }

  const parsed = await parseMetadataHtml('<title>Scanner Title</title>', ChunkRewriter as never)
  assert.equal(buildWebsiteMetadata('https://example.com', 'https://example.com/', parsed).title, 'Split Title')
})

test('title character references are decoded once after the chunks are joined', () => {
  const collector = createMetadataCollector()
  collector.title.element()
  collector.title.text({ text: 'Tom &am' })
  collector.title.text({ text: 'p; Jerry &#x1f680; &amp;amp;' })
  const data = buildWebsiteMetadata('https://example.com', 'https://example.com/', collector.collected())
  assert.equal(data.title, 'Tom & Jerry 🚀 &amp;')
})

test('redirects 301 and 302 land on the validated target', async () => {
  for (const status of [301, 302]) {
    let calls = 0
    const data = await extractWebsiteMetadata('https://example.com/start', {
      fetch: async (url) => {
        calls += 1
        if (calls === 1) {
          assert.equal(String(url), 'https://example.com/start')
          return new Response(null, { status, headers: { location: '/landed' } })
        }
        assert.equal(String(url), 'https://example.com/landed')
        return htmlResponse('<title>Landed</title>')
      },
    })
    assert.equal(data.finalUrl, 'https://example.com/landed')
    assert.equal(data.title, 'Landed')
    assert.equal(data.inputUrl, 'https://example.com/start')
  }
})

test('http upgrades to https and https does not downgrade to http', async () => {
  const upgraded = await extractWebsiteMetadata('http://example.com/start', {
    fetch: async (url) => {
      if (String(url) === 'http://example.com/start') {
        return new Response(null, { status: 302, headers: { location: 'https://example.com/secure' } })
      }
      return htmlResponse('<title>Secure</title>')
    },
  })
  assert.equal(upgraded.finalUrl, 'https://example.com/secure')

  const code = await metadataErrorCode('https://example.com/start', async () => new Response(null, {
    status: 302,
    headers: { location: 'http://example.com/plain' },
  }))
  assert.equal(code, 'BLOCKED_URL')
})

test('a redirect to a blocked address is rejected before the next request', async () => {
  let calls = 0
  const code = await metadataErrorCode('https://example.com/start', async () => {
    calls += 1
    return new Response('redirect', {
      status: 302,
      headers: { location: 'http://127.0.0.1/secret' },
    })
  })
  assert.equal(code, 'BLOCKED_URL')
  assert.equal(calls, 1)
})

test('more than three redirects fails without another fetch', async () => {
  let calls = 0
  const code = await metadataErrorCode('https://example.com/start', async () => {
    calls += 1
    return new Response(null, { status: 302, headers: { location: `/r${calls}` } })
  })
  assert.equal(code, 'FETCH_FAILED')
  assert.equal(calls, 4)
})

test('an aborted fetch is a timeout', async () => {
  await assert.rejects(
    () => extractWebsiteMetadata('https://example.com', {
      timeoutMs: 30,
      fetch: (_url, init) => new Promise((_resolve, reject) => {
        const signal = init?.signal
        if (!signal) {
          reject(new Error('missing signal'))
          return
        }
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
    }),
    (error: unknown) => error instanceof MetadataError && error.code === 'FETCH_TIMEOUT',
  )
})

test('non-html responses are rejected', async () => {
  for (const contentType of ['application/pdf', 'image/png', 'application/zip', 'application/octet-stream']) {
    const code = await metadataErrorCode('https://example.com/file', async () => htmlResponse('nope', { contentType }))
    assert.equal(code, 'UNSUPPORTED_CONTENT')
  }
  const missing = await metadataErrorCode('https://example.com/file', async () => new Response('nope', { status: 200 }))
  assert.equal(missing, 'UNSUPPORTED_CONTENT')
})

test('xhtml is accepted and remote errors are fetch failures', async () => {
  const xhtml = await extractWebsiteMetadata('https://example.com', {
    fetch: async () => htmlResponse('<title>X</title>', { contentType: 'application/xhtml+xml; charset=utf-8' }),
  })
  assert.equal(xhtml.title, 'X')

  for (const status of [403, 404, 500]) {
    const code = await metadataErrorCode('https://example.com', async () => htmlResponse('no', { status }))
    assert.equal(code, 'FETCH_FAILED')
  }
})

test('html larger than the limit is truncated, cancelled, and still parsed', async () => {
  assert.equal(METADATA_HTML_BYTE_LIMIT, 512 * 1024)
  let cancelled = false
  const html = `<title>Big</title>${'x'.repeat(METADATA_HTML_BYTE_LIMIT)}`
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(html))
    },
    cancel() {
      cancelled = true
    },
  })
  const data = await extractWebsiteMetadata('https://example.com', {
    fetch: async () => new Response(stream, { status: 200, headers: { 'content-type': 'text/html' } }),
  })
  assert.equal(data.title, 'Big')
  assert.equal(cancelled, true)
})

test('blocked and invalid urls are classified before any fetch', async () => {
  let calls = 0
  const fetchImpl: typeof fetch = async () => {
    calls += 1
    return htmlResponse('<title>No</title>')
  }
  const blocked = [
    'http://localhost',
    'http://localhost.',
    'http://app.localhost',
    'http://127.0.0.1/admin',
    'http://127.1/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://0177.0.0.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://10.1.2.3/',
    'http://192.168.1.20/',
    'http://172.16.0.5/',
    'http://169.254.169.254/latest/meta-data',
    'http://0.0.0.0/',
    'https://metadata.google.internal/',
    'http://127.0.0.1.nip.io/',
    'https://user:pass@example.com/',
    'https://user@example.com/',
    'https://example.com\\@evil.example/',
  ]
  for (const input of blocked) {
    assert.equal(checkFetchUrl(input).ok, false)
    assert.equal(await metadataErrorCode(input, fetchImpl), 'BLOCKED_URL', input)
  }

  const invalid = ['', 'not a url', 'javascript:alert(1)', 'ftp://example.com/a', 'file:///etc/passwd', 'https://']
  for (const input of invalid) {
    assert.equal(await metadataErrorCode(input, fetchImpl), 'INVALID_URL', input)
  }
  assert.equal(calls, 0)
  assert.equal(checkFetchUrl('https://8.8.8.8/').ok, true)
  assert.equal(checkFetchUrl('https://example.com/path?q=1').ok, true)
})

test('fetch uses a manual redirect and does not forward caller credentials', async () => {
  let init: RequestInit | undefined
  await extractWebsiteMetadata('https://example.com', {
    fetch: async (_url, options) => {
      init = options
      return htmlResponse('<title>Ok</title>')
    },
  })
  assert.ok(init)
  assert.equal(init.method, 'GET')
  assert.equal(init.redirect, 'manual')
  const headers = new Headers(init.headers)
  assert.equal(headers.get('authorization'), null)
  assert.equal(headers.get('cookie'), null)
  assert.equal(headers.get('user-agent'), 'building.pub-metadata/0 (+https://building.pub)')
})

test('URL validation still rejects every C0 control and DEL before URL normalization', () => {
  const base = new URL('https://example.com/')
  for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127]) {
    const control = String.fromCharCode(code)
    assert.deepEqual(checkFetchUrl(`https://example.com/a${control}b`), { ok: false, code: 'INVALID_URL' })
    assert.equal(toPublicHttpUrl(`/a${control}b`, base), null)
  }
  assert.equal(toPublicHttpUrl('/a\\b', base), null)
  assert.equal(toPublicHttpUrl('/a?x=1&y=2', base), 'https://example.com/a?x=1&y=2')
})

test('request body accepts only a url string', () => {
  assert.equal(parseMetadataRequestBody({ url: ' https://example.com ' }), ' https://example.com ')
  assert.throws(() => parseMetadataRequestBody(null), MetadataError)
  assert.throws(() => parseMetadataRequestBody({ url: 12 }), MetadataError)
  assert.throws(() => parseMetadataRequestBody({ headers: { authorization: 'secret' } }), MetadataError)
})

test('rate limit failures stop the request and a missing binding does not pass', async () => {
  await enforceMetadataRateLimit({ limit: async () => ({ success: true }) }, 'metadata-extract:203.0.113.8')
  await assert.rejects(
    () => enforceMetadataRateLimit(null, 'metadata-extract:unknown'),
    (error: unknown) => error instanceof MetadataError && error.code === 'SERVICE_UNAVAILABLE',
  )
  await assert.rejects(
    () => enforceMetadataRateLimit({ limit: async () => ({ success: false }) }, 'metadata-extract:203.0.113.8'),
    (error: unknown) => error instanceof MetadataError && error.code === 'RATE_LIMITED',
  )
  await assert.rejects(
    () => enforceMetadataRateLimit({
      limit: async () => {
        throw new Error('binding down')
      },
    }, 'metadata-extract:203.0.113.8'),
    (error: unknown) => error instanceof MetadataError && error.code === 'SERVICE_UNAVAILABLE',
  )
})

test('error responses use the public contract', () => {
  assert.deepEqual(metadataErrorBody('FETCH_TIMEOUT'), {
    success: false,
    error: { code: 'FETCH_TIMEOUT', message: 'Unable to fetch website metadata.' },
  })
  assert.equal(METADATA_ERROR_STATUS.INVALID_URL, 400)
  assert.equal(METADATA_ERROR_STATUS.PAYLOAD_TOO_LARGE, 413)
  assert.deepEqual(metadataErrorBody('PAYLOAD_TOO_LARGE'), {
    success: false,
    error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the allowed size.' },
  })
  assert.equal(METADATA_ERROR_STATUS.BLOCKED_URL, 400)
  assert.equal(METADATA_ERROR_STATUS.FETCH_FAILED, 502)
  assert.equal(METADATA_ERROR_STATUS.FETCH_TIMEOUT, 504)
  assert.equal(METADATA_ERROR_STATUS.UNSUPPORTED_CONTENT, 415)
  assert.equal(METADATA_ERROR_STATUS.RATE_LIMITED, 429)
  assert.equal(METADATA_ERROR_STATUS.SERVICE_UNAVAILABLE, 503)
  assert.equal(METADATA_ERROR_STATUS.EXTRACTION_FAILED, 422)
  assert.equal(metadataErrorBody('BLOCKED_URL').error.message.includes('127.0.0.1'), false)
  const unavailable = metadataErrorBody('SERVICE_UNAVAILABLE')
  assert.equal(unavailable.error.message.includes('binding'), false)
  assert.equal(unavailable.error.message.includes('METADATA_RATE_LIMITER'), false)
})

test('the post route enforces the limiter, ignores extra body fields, and returns metadata', async () => {
  const globalScope = globalThis as unknown as {
    defineEventHandler?: (handler: (event: RouteEvent) => Promise<RouteResult>) => (event: RouteEvent) => Promise<RouteResult>
    getRequestURL?: (event: unknown) => URL
    getHeader?: (event: RouteEvent, name: string) => string | undefined
    getRequestHeader?: (event: RouteEvent, name: string) => string | undefined
    setResponseHeader?: (event: RouteEvent, name: string, value: string) => void
    setResponseStatus?: (event: RouteEvent, status: number) => void
  }
  interface RouteEvent {
    context: {
      cloudflare?: { env?: { METADATA_RATE_LIMITER?: { limit: (options: { key: string }) => Promise<{ success: boolean }> } } }
    }
    headers: Record<string, string | undefined>
    web: { request: Request }
    status: number
  }
  type RouteResult = { success: true, data: { title: string | null } } | { success: false, error: { code: string, message: string } }

  globalScope.defineEventHandler = handler => handler
  globalScope.getRequestURL = () => new URL('https://building.pub/api/metadata/extract')
  globalScope.getHeader = (event, name) => event.headers[name]
  globalScope.getRequestHeader = (event, name) => event.headers[name]
  globalScope.setResponseHeader = () => {}
  globalScope.setResponseStatus = (event, status) => {
    event.status = status
  }

  function routeEvent(body: BodyInit, init: {
    headers?: Record<string, string | undefined>
    limiter?: { limit: (options: { key: string }) => Promise<{ success: boolean }> } | null
  } = {}): RouteEvent {
    const headers: Record<string, string | undefined> = {
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.10',
      ...init.headers,
    }
    const request = new Request('https://building.pub/api/metadata/extract', {
      method: 'POST',
      body,
      duplex: 'half',
    } as RequestInit)
    const limiter = init.limiter === null
      ? undefined
      : init.limiter ?? { limit: async () => ({ success: true }) }
    return {
      context: { cloudflare: { env: limiter ? { METADATA_RATE_LIMITER: limiter } : {} } },
      headers,
      web: { request },
      status: 200,
    }
  }

  const previousFetch = globalThis.fetch
  let fetches = 0
  globalThis.fetch = (async () => {
    fetches += 1
    return htmlResponse('<title>From Route</title>')
  }) as typeof fetch
  try {
    const { default: handler } = await import('../api/metadata/extract.post.ts')
    let limitedKey = ''
    const raw = JSON.stringify({ url: 'https://example.com', headers: { authorization: 'secret' }, method: 'POST' })
    const allowed = routeEvent(raw, {
      headers: { 'content-length': String(encoder.encode(raw).byteLength) },
      limiter: {
        limit: async ({ key }) => {
          limitedKey = key
          return { success: true }
        },
      },
    })
    const success = await handler(allowed as never)
    assert.equal(limitedKey, 'metadata-extract:203.0.113.10')
    assert.equal(allowed.status, 200)
    assert.equal(fetches, 1)
    assert.equal(success.success, true)
    if (success.success) assert.equal(success.data.title, 'From Route')

    const limited = routeEvent(raw, { limiter: { limit: async () => ({ success: false }) } })
    const denied = await handler(limited as never)
    assert.equal(limited.status, 429)
    assert.deepEqual(denied, metadataErrorBody('RATE_LIMITED'))
    assert.equal(fetches, 1)

    const missing = routeEvent(raw, { limiter: null })
    const unavailable = await handler(missing as never)
    assert.equal(missing.status, 503)
    assert.deepEqual(unavailable, metadataErrorBody('SERVICE_UNAVAILABLE'))
    assert.equal(fetches, 1)

    const broken = routeEvent(raw, {
      limiter: {
        limit: async () => {
          throw new Error('binding down')
        },
      },
    })
    const brokenResult = await handler(broken as never)
    assert.equal(broken.status, 503)
    assert.deepEqual(brokenResult, metadataErrorBody('SERVICE_UNAVAILABLE'))
    assert.equal(fetches, 1)

    const declared = routeEvent(raw, { headers: { 'content-length': '9000' } })
    const declaredResult = await handler(declared as never)
    assert.equal(declared.status, 413)
    assert.deepEqual(declaredResult, metadataErrorBody('PAYLOAD_TOO_LARGE'))
    assert.equal(fetches, 1)

    const pad = 'a'.repeat(100_000)
    const oversizedRaw = JSON.stringify({ url: 'https://example.com', pad })
    assert.ok(encoder.encode(oversizedRaw).byteLength > 8 * 1024)
    let pulls = 0
    let produced = 0
    const oversizedBytes = encoder.encode(oversizedRaw)
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1
        if (produced >= oversizedBytes.byteLength) {
          controller.close()
          return
        }
        const end = Math.min(produced + 1024, oversizedBytes.byteLength)
        controller.enqueue(oversizedBytes.subarray(produced, end))
        produced = end
      },
    })
    const streamed = routeEvent(stream)
    const streamedResult = await handler(streamed as never)
    assert.equal(streamed.status, 413)
    assert.deepEqual(streamedResult, metadataErrorBody('PAYLOAD_TOO_LARGE'))
    assert.equal(fetches, 1)
    assert.ok(produced < oversizedBytes.byteLength)
    assert.ok(pulls < 20)
  } finally {
    globalThis.fetch = previousFetch
  }
})
