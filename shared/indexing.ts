export const INDEXABLE_PATHS = ['/', '/our-vision', '/directory', '/builders', '/submit', '/discover', '/products', '/categories', '/about'] as const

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
    'Disallow: /',
    '',
    `Sitemap: ${absoluteUrl(siteUrl, '/sitemap.xml')}`,
    '',
  ].join('\n')
}

export function renderSitemapXml(siteUrl: string): string {
  const urls = INDEXABLE_PATHS.map(path => `  <url><loc>${xmlEscape(absoluteUrl(siteUrl, path))}</loc></url>`)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}
