import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildWebsiteMetadata, parseMetadataHtml, type WebsiteMetadata } from './parser.ts'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const page = 'https://example.com/docs/page'

const entityHtml = `<!doctype html><html><head>
<title>Tom &amp; Jerry &#x1f680;</title>
<meta name="description" content="Tools &amp; APIs &quot;quoted&quot; It&#39;s">
<meta property="og:image" content="/og.png?a=1&amp;b=2">
<link rel="canonical" href="/?a=1&amp;b=2">
<link rel="icon" href="/fav.png?a=1&amp;b=2">
</head></html>`

const onceHtml = `<title>&amp;amp;</title><meta name="application-name" content="&amp;amp;">`
const priorityHtml = `<title>HTML &amp; Title</title><meta property="og:title" content="OG &amp; Title">`

async function loadWorkersParser() {
  const requireFromWrangler = createRequire(realpathSync(path.join(root, 'node_modules/wrangler/package.json')))
  const esbuild = requireFromWrangler('esbuild') as {
    build: (options: Record<string, unknown>) => Promise<{ outputFiles: Array<{ text: string }> }>
  }
  const bundled = await esbuild.build({
    stdin: {
      contents: `
        import { buildWebsiteMetadata, parseMetadataHtml } from './server/utils/metadata/parser.ts'
        const page = ${JSON.stringify(page)}
        export default {
          async fetch(request) {
            const html = await request.text()
            if (typeof HTMLRewriter !== 'function') throw new Error('Native HTMLRewriter is required')
            class StreamingRewriter {
              inner = new HTMLRewriter()
              on(selector, handler) {
                this.inner.on(selector, handler)
                return this
              }
              transform() {
                const bytes = new TextEncoder().encode(html)
                let offset = 0
                return this.inner.transform(new Response(new ReadableStream({
                  pull(controller) {
                    if (offset === bytes.length) controller.close()
                    else controller.enqueue(bytes.subarray(offset, ++offset))
                  },
                })))
              }
            }
            const collected = await parseMetadataHtml(
              html,
              request.headers.has('x-segmented') ? StreamingRewriter : HTMLRewriter,
            )
            const data = buildWebsiteMetadata(page, page, collected)
            return Response.json(data)
          },
        }
      `,
      resolveDir: root,
      sourcefile: 'metadata-htmlrewriter-worker.ts',
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  })
  const script = bundled.outputFiles[0]?.text
  if (!script) throw new Error('HTMLRewriter worker bundle was empty')
  const { Miniflare } = await import(requireFromWrangler.resolve('miniflare')) as {
    Miniflare: new (options: { cf: false, modules: boolean, script: string, compatibilityDate: string }) => {
      dispatchFetch: (url: string, init?: RequestInit) => Promise<Response>
      dispose: () => Promise<void>
    }
  }
  return new Miniflare({
    cf: false,
    modules: true,
    script,
    compatibilityDate: '2026-07-28',
  })
}

async function parseInNode(html: string) {
  const collected = await parseMetadataHtml(html, null)
  return buildWebsiteMetadata(page, page, collected)
}

test('workers HTMLRewriter and the node fallback follow HTML character reference rules', { timeout: 60_000 }, async (t) => {
  const worker = await loadWorkersParser()
  try {
    const fixtures: Array<{ name: string, html: string, expected: Partial<WebsiteMetadata> }> = [
      {
        name: 'original sample and resource URLs',
        html: entityHtml,
        expected: {
          title: 'Tom & Jerry 🚀',
          description: 'Tools & APIs "quoted" It\'s',
          imageUrl: 'https://example.com/og.png?a=1&b=2',
          canonicalUrl: 'https://example.com/?a=1&b=2',
          faviconUrl: 'https://example.com/fav.png?a=1&b=2',
        },
      },
      { name: 'decode once', html: onceHtml, expected: { title: '&amp;', siteName: '&amp;' } },
      { name: 'OG priority', html: priorityHtml, expected: { title: 'OG & Title' } },
      {
        name: 'standard named references including two code points',
        html: '<title>&copy; &eacute; &euro; &reg; &hellip; &trade; &NotEqualTilde;</title>',
        expected: { title: '© é € ® … ™ ≂̸' },
      },
      {
        name: 'legacy references without semicolons',
        html: '<title>Tom &amp Jerry &#169 text &#X1f680</title>',
        expected: { title: 'Tom & Jerry © text 🚀' },
      },
      {
        name: 'case sensitive names',
        html: '<title>&Amp; &Nbsp; &AMP;</title>',
        expected: { title: '&Amp; &Nbsp; &' },
      },
      {
        name: 'numeric replacement and C1 compatibility',
        html: '<title>&#0; &#55296; &#x110000; &#128; &#x82; &#x9F;</title>',
        expected: { title: '� � � € ‚ Ÿ' },
      },
      {
        name: 'text allows legacy references before alphanumeric and equals',
        html: '<title>&copycat &amp=1 &notit;</title>',
        expected: { title: '©cat &=1 ¬it;' },
      },
      {
        name: 'attributes retain ambiguous ampersands',
        html: `<meta property="og&#58;title" content="&copycat &amp=1 &notit; &copy &eacute;">
          <meta property="og:description" content="&copy; &Amp; &#128 &amp;amp;">
          <meta property="og:image" content="/og.png?a=1&amp=2&amp;b=3">
          <link rel="i&#99;on" href="/fav.ico?a=1&amp=2&amp;b=3">
          <link rel="canon&#105;cal" href="/?a=1&amp=2&amp;b=3">`,
        expected: {
          title: '&copycat &amp=1 &notit; © é',
          description: '© &Amp; € &amp;',
          imageUrl: 'https://example.com/og.png?a=1&amp=2&b=3',
          faviconUrl: 'https://example.com/fav.ico?a=1&amp=2&b=3',
          canonicalUrl: 'https://example.com/?a=1&amp=2&b=3',
        },
      },
      {
        name: 'double encoded attributes are decoded once',
        html: `<meta property="og:title" content="&amp;copy;">
          <meta property="og:description" content="&#38;amp;">
          <meta property="og:image" content="/og.png?a=1&amp;amp;b=2">
          <link rel="icon" href="/fav.ico?a=1&amp;amp;b=2">
          <link rel="canonical" href="/?a=1&amp;amp;b=2">`,
        expected: {
          title: '&copy;',
          description: '&amp;',
          imageUrl: 'https://example.com/og.png?a=1&amp;b=2',
          faviconUrl: 'https://example.com/fav.ico?a=1&amp;b=2',
          canonicalUrl: 'https://example.com/?a=1&amp;b=2',
        },
      },
      {
        name: 'unknown and malformed references stay literal',
        html: '<title>&unknown; &#xZZ; &#; &;</title>',
        expected: { title: '&unknown; &#xZZ; &#; &;' },
      },
    ]
    for (const fixture of fixtures) {
      await t.test(fixture.name, async () => {
        const fallback = await parseInNode(fixture.html)
        for (const [key, value] of Object.entries(fixture.expected)) {
          assert.deepEqual(fallback[key as keyof WebsiteMetadata], value)
        }
        // Both ordinary and one-byte input streams use the real HTMLRewriter.
        for (const segmented of [false, true]) {
          const response = await worker.dispatchFetch('https://example.com/parse', {
            method: 'POST',
            body: fixture.html,
            headers: segmented ? { 'x-segmented': '1' } : {},
          })
          assert.equal(response.status, 200)
          assert.deepEqual(await response.json(), fallback)
        }
      })
    }
  } finally {
    await worker.dispose()
  }
})
