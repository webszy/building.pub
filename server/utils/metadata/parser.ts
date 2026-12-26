import { decodeHTML, decodeHTMLAttribute } from 'entities/decode'
import { MetadataError } from './errors'
import { rootFaviconCandidate, toPublicHttpUrl } from './url'

const TITLE_MAX = 300
const DESCRIPTION_MAX = 1000
const SITE_NAME_MAX = 200

export interface WebsiteMetadata {
  inputUrl: string
  finalUrl: string
  title: string | null
  description: string | null
  siteName: string | null
  imageUrl: string | null
  faviconUrl: string | null
  canonicalUrl: string | null
  og: {
    title: string | null
    description: string | null
    image: string | null
    siteName: string | null
    url: string | null
    type: string | null
  }
  twitter: {
    title: string | null
    description: string | null
    image: string | null
  }
}

interface MetaTag {
  key: string
  content: string
}

interface LinkTag {
  rel: string
  href: string
}

export interface CollectedMetadata {
  title: string
  metas: MetaTag[]
  links: LinkTag[]
}

interface RewriterElement {
  getAttribute(name: string): string | null
}

interface RewriterText {
  text: string
}

interface RewriterHandler {
  element?: (element: RewriterElement) => void
  text?: (text: RewriterText) => void
}

interface Rewriter {
  on(selector: string, handler: RewriterHandler): Rewriter
  transform(response: Response): Response
}

type RewriterConstructor = new () => Rewriter

export function createMetadataCollector() {
  let title = ''
  let captureTitle = false
  let seenTitle = false
  const metas: MetaTag[] = []
  const seenMeta = new Set<string>()
  const links: LinkTag[] = []

  return {
    title: {
      element() {
        if (seenTitle) {
          captureTitle = false
          return
        }
        seenTitle = true
        captureTitle = true
        title = ''
      },
      text(chunk: RewriterText) {
        if (!seenTitle) {
          seenTitle = true
          captureTitle = true
        }
        if (captureTitle) title += chunk.text
      },
    } satisfies RewriterHandler,
    meta: {
      element(element: RewriterElement) {
        const content = element.getAttribute('content')
        const key = decodeHTMLAttribute(element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase()
        if (!content || key.length === 0 || seenMeta.has(key)) return
        seenMeta.add(key)
        metas.push({ key, content })
      },
    } satisfies RewriterHandler,
    link: {
      element(element: RewriterElement) {
        const rel = element.getAttribute('rel')
        const href = element.getAttribute('href')
        if (!rel || !href) return
        links.push({ rel, href })
      },
    } satisfies RewriterHandler,
    collected(): CollectedMetadata {
      // Title chunks are joined first. Both runtimes store raw character
      // references, so this is the only decode pass.
      return {
        title: decodeHTML(title),
        metas: metas.map(meta => ({ key: meta.key, content: decodeHTMLAttribute(meta.content) })),
        links: links.map(link => ({ rel: decodeHTMLAttribute(link.rel), href: decodeHTMLAttribute(link.href) })),
      }
    },
  }
}

export async function parseMetadataHtml(
  html: string,
  rewriter: RewriterConstructor | null = readHtmlRewriter(),
): Promise<CollectedMetadata> {
  const collector = createMetadataCollector()
  try {
    if (rewriter) await consumeWithRewriter(html, collector, rewriter)
    else scanHtmlTags(html, collector)
  } catch (error) {
    if (error instanceof MetadataError) throw error
    throw new MetadataError('EXTRACTION_FAILED')
  }
  return collector.collected()
}

export function buildWebsiteMetadata(
  inputUrl: string,
  finalUrl: string,
  collected: CollectedMetadata,
): WebsiteMetadata {
  const page = new URL(finalUrl)
  const ogTitle = cleanText(metaContent(collected, 'og:title'), TITLE_MAX)
  const ogDescription = cleanText(metaContent(collected, 'og:description'), DESCRIPTION_MAX)
  const ogSiteName = cleanText(metaContent(collected, 'og:site_name'), SITE_NAME_MAX)
  const ogType = cleanText(metaContent(collected, 'og:type'), SITE_NAME_MAX)
  const twitterTitle = cleanText(metaContent(collected, 'twitter:title'), TITLE_MAX)
  const twitterDescription = cleanText(metaContent(collected, 'twitter:description'), DESCRIPTION_MAX)
  const htmlTitle = cleanText(collected.title, TITLE_MAX)
  const metaDescription = cleanText(metaContent(collected, 'description'), DESCRIPTION_MAX)
  const applicationName = cleanText(metaContent(collected, 'application-name'), SITE_NAME_MAX)
  const ogImage = absoluteResource(metaContent(collected, 'og:image'), page)
  const twitterImage = absoluteResource(metaContent(collected, 'twitter:image'), page)
  const ogUrl = absoluteResource(metaContent(collected, 'og:url'), page)
  const canonicalUrl = absoluteResource(firstLink(collected.links, relTokensHave('canonical')), page)
  const faviconUrl = absoluteResource(firstLink(collected.links, rel => faviconTier(rel) === 'icon'), page)
    ?? absoluteResource(firstLink(collected.links, rel => faviconTier(rel) === 'shortcut'), page)
    ?? absoluteResource(firstLink(collected.links, rel => faviconTier(rel) === 'apple'), page)
    // Root /favicon.ico is only a candidate. This does not request the file.
    ?? rootFaviconCandidate(page)

  return {
    inputUrl,
    finalUrl: page.href,
    title: ogTitle ?? twitterTitle ?? htmlTitle,
    description: ogDescription ?? twitterDescription ?? metaDescription,
    siteName: ogSiteName ?? applicationName,
    imageUrl: ogImage ?? twitterImage,
    faviconUrl,
    canonicalUrl,
    og: {
      title: ogTitle,
      description: ogDescription,
      image: ogImage,
      siteName: ogSiteName,
      url: ogUrl,
      type: ogType,
    },
    twitter: {
      title: twitterTitle,
      description: twitterDescription,
      image: twitterImage,
    },
  }
}

function readHtmlRewriter(): RewriterConstructor | null {
  const candidate = (globalThis as { HTMLRewriter?: RewriterConstructor }).HTMLRewriter
  return typeof candidate === 'function' ? candidate : null
}

async function consumeWithRewriter(
  html: string,
  collector: ReturnType<typeof createMetadataCollector>,
  RewriterCtor: RewriterConstructor,
): Promise<void> {
  const response = new RewriterCtor()
    .on('title', collector.title)
    .on('meta', collector.meta)
    .on('link', collector.link)
    .transform(new Response(html))
  await response.arrayBuffer()
}

function scanHtmlTags(html: string, collector: ReturnType<typeof createMetadataCollector>): void {
  const source = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(source)
  if (titleMatch) {
    collector.title.element?.()
    const text = (titleMatch[1] ?? '').replace(/<[^>]+>/g, '')
    collector.title.text?.({ text })
  }

  for (const tag of source.match(/<meta\b[^>]*>/gi) ?? []) {
    collector.meta.element?.(elementFrom(tag))
  }
  for (const tag of source.match(/<link\b[^>]*>/gi) ?? []) {
    collector.link.element?.(elementFrom(tag))
  }
}

function elementFrom(tag: string): RewriterElement {
  const attributes = new Map<string, string>()
  const pattern = /([^\s/<=>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  for (const match of tag.matchAll(pattern)) {
    const name = match[1]?.toLowerCase()
    if (!name || name.startsWith('<')) continue
    if (attributes.has(name)) continue
    const raw = match[2] ?? match[3] ?? match[4]
    if (raw === undefined) continue
    attributes.set(name, raw)
  }
  return {
    getAttribute(name: string) {
      return attributes.get(name.toLowerCase()) ?? null
    },
  }
}

function metaContent(collected: CollectedMetadata, key: string): string | null {
  return collected.metas.find(meta => meta.key === key)?.content ?? null
}

function firstLink(links: LinkTag[], matches: (rel: string) => boolean): string | null {
  return links.find(link => matches(link.rel))?.href ?? null
}

function relTokensHave(token: string): (rel: string) => boolean {
  return (rel: string) => relTokens(rel).has(token)
}

function relTokens(rel: string): Set<string> {
  return new Set(rel.trim().toLowerCase().split(/\s+/).filter(token => token.length > 0))
}

function faviconTier(rel: string): 'icon' | 'shortcut' | 'apple' | null {
  const tokens = relTokens(rel)
  const normalized = [...tokens].join(' ')
  if (tokens.has('icon') && !tokens.has('shortcut')) return 'icon'
  if (normalized === 'shortcut icon' || (tokens.has('shortcut') && tokens.has('icon'))) return 'shortcut'
  if (tokens.has('apple-touch-icon')) return 'apple'
  return null
}

function absoluteResource(value: string | null, page: URL): string | null {
  if (!value) return null
  return toPublicHttpUrl(value, page)
}

function cleanText(value: string | null | undefined, max: number): string | null {
  if (!value) return null
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (cleaned.length === 0) return null
  return cleaned.length > max ? cleaned.slice(0, max).trim() : cleaned
}
