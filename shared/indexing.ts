export const INDEXABLE_PATHS = ['/', '/our-vision', '/builders', '/submit', '/directory', '/mcp'] as const

const INDEXABLE_PATH_SET: ReadonlySet<string> = new Set(INDEXABLE_PATHS)
const INDEXABLE_PREFIXES = ['/builder/', '/product/', '/products/'] as const

export function isIndexablePath(path: string, hasQuery = false): boolean {
  if (hasQuery) return false
  if (INDEXABLE_PATH_SET.has(path)) return true
  return INDEXABLE_PREFIXES.some((prefix) => {
    if (!path.startsWith(prefix)) return false
    const slug = path.slice(prefix.length)
    return slug.length > 0 && !slug.includes('/')
  })
}

function absoluteUrl(siteUrl: string, path: string): string {
  return new URL(path, siteUrl).href
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;')
}

export function renderRobotsTxt(siteUrl: string): string {
  const allows = [
    ...INDEXABLE_PATHS.map(path => path === '/' ? 'Allow: /$' : `Allow: ${path}$`),
    ...INDEXABLE_PREFIXES.map(prefix => `Allow: ${prefix}`),
  ]
  return [
    'User-agent: *',
    ...allows,
    'Allow: /tools/',
    'Allow: /llms.txt$',
    'Allow: /sitemap.xml$',
    'Disallow: /',
    '',
    // Search crawlers follow the public allowlist above. Training crawlers
    // have their own more specific group.
    'User-agent: GPTBot',
    'User-agent: ClaudeBot',
    'User-agent: Google-Extended',
    'Disallow: /',
    '',
    `Sitemap: ${absoluteUrl(siteUrl, '/sitemap.xml')}`,
    '',
  ].join('\n')
}

export function renderSitemapXml(siteUrl: string, entries: { path: string, changed: Date }[] = [], allowed = true) {
  const urls = new Map<string, string>()
  if (allowed) {
    for (const path of INDEXABLE_PATHS) urls.set(path, '')
    for (const { path, changed } of entries) {
      if (!/^\/(product|builder)\/[a-z0-9-]+$/.test(path)) continue
      const time = changed.getTime()
      urls.set(path, time > 0 && time <= Date.now() ? '<lastmod>' + changed.toISOString() + '</lastmod>' : '')
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...Array.from(urls, ([path, modified]) => `  <url><loc>${xmlEscape(absoluteUrl(siteUrl, path))}</loc>${modified}</url>`),
    '</urlset>',
    '',
  ].join('\n')
}
