import type { BuilderDetail } from './builders'
import type { ProjectPublic } from './projects'
import { absoluteSiteUrl, siteBrand, sitePages } from './site'
import { isProjectSlug, parseHttpUrl } from './submissions'
import { plain } from './page-content'

type Kind = 'project' | 'builder'
type Link = { slug: string, name: string }
const graph = (...nodes: Record<string, unknown>[]) => ({ '@context': 'https://schema.org', '@graph': nodes })
const website = { '@id': absoluteSiteUrl('/#website'), '@type': 'WebSite', url: absoluteSiteUrl('/'), name: siteBrand.name }
const urlFor = (kind: Kind, slug: string) => absoluteSiteUrl((kind === 'project' ? '/product/' : '/builder/') + slug)
const directory = (kind: Kind) => kind === 'project' ? '/directory' : '/builders'
const text = (value: string | null, limit = 2000) => {
  const cleaned = plain(value, limit)
  return !cleaned || /[^\s@]+@[^\s@]+\.[a-z]+|(?:token|password|secret|code)=[^\s]+/i.test(cleaned) ? undefined : cleaned
}

// Keep the directory identity independent of campaigns and mirror links.
// Do not promote signed, private or ambiguous query links as official URLs.
function publicUrl(value: string | null) {
  if (!value || !parseHttpUrl(value)) return undefined
  const url = new URL(value)
  if (url.protocol !== 'https:' || /@|%40/i.test(url.pathname)) return undefined
  for (const key of [...url.searchParams.keys()]) {
    if (!/^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) return undefined
    url.searchParams.delete(key)
  }
  url.hash = ''
  return url.href
}

function references(kind: Kind, rows: Link[]) {
  const unique = new Map<string, { '@id': string, name: string }>()
  for (const row of rows) {
    const name = text(row.name, 80)
    if (name && isProjectSlug(row.slug)) unique.set(row.slug, { '@id': urlFor(kind, row.slug) + '#' + kind, name })
  }
  return [...unique.values()]
}

function detail(kind: Kind, row: Link & { publishedAt: string | null, updatedAt: string }, entity: Record<string, unknown>) {
  const name = text(row.name, 80)
  if (!name || !isProjectSlug(row.slug) || !row.updatedAt) return null
  const url = urlFor(kind, row.slug)
  const id = url + '#' + kind
  // The dates describe this directory page, not a product release or a person.
  return graph({
    '@type': kind === 'builder' ? 'ProfilePage' : 'WebPage', '@id': url + '#page', url, name,
    ...(row.publishedAt && { datePublished: row.publishedAt }), dateModified: row.updatedAt,
    mainEntity: { '@id': id }, isPartOf: { '@id': website['@id'] }, breadcrumb: { '@id': url + '#breadcrumb' },
  }, {
    '@id': id, name, url, ...entity,
  }, {
    '@type': 'BreadcrumbList', '@id': url + '#breadcrumb',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: kind === 'project' ? 'Directory' : 'Builders', item: absoluteSiteUrl(directory(kind)) },
      { '@type': 'ListItem', position: 2, name, item: url },
    ],
  })
}

export function projectGraph(project: ProjectPublic | null) {
  if (!project) return null
  const creator = references('builder', project.builders)
  const type = project.kind === 'Web App' ? 'WebApplication'
    : project.category === 'Mobile Apps' && !project.kind ? 'MobileApplication'
      : project.kind || project.category === 'Web Apps' ? 'SoftwareApplication' : 'CreativeWork'
  return detail('project', project, {
    '@type': type,
    description: text(project.description) ?? text(project.tagline),
    sameAs: publicUrl(project.websiteUrl), image: publicUrl(project.previewImageUrl) ?? publicUrl(project.logoUrl),
    ...(type === 'CreativeWork' ? { genre: project.category } : { applicationCategory: project.category }),
    ...(creator.length ? { creator } : {}),
  })
}

export function builderGraph(profile: BuilderDetail | null) {
  if (!profile) return null
  const works = references('project', profile.projects)
  if (!works.length) return null
  const links = [profile.websiteUrl, profile.githubUrl, profile.xUrl, profile.linkedinUrl].map(publicUrl).filter(Boolean)
  return detail('builder', profile, {
    '@type': !profile.type ? 'Thing' : profile.type === 'Person' ? 'Person' : 'Organization',
    description: text(profile.bio) ?? text(profile.headline), image: publicUrl(profile.avatarUrl),
    ...(links.length ? { sameAs: [...new Set(links)] } : {}),
    '@reverse': { creator: works },
  })
}

export function listGraph(kind: Kind, rows: Link[]) {
  const items = references(kind, rows)
  if (!items.length) return null
  const url = absoluteSiteUrl(directory(kind))
  return graph({
    '@type': 'CollectionPage', '@id': url + '#page', url,
    mainEntity: { '@id': url + '#list' }, isPartOf: { '@id': website['@id'] },
  }, {
    '@type': 'ItemList', '@id': url + '#list',
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, item, url: item['@id'].split('#')[0] })),
  })
}

export function homeGraph() {
  return graph(website, {
    '@type': 'WebPage', '@id': absoluteSiteUrl('/#page'), url: website.url, name: siteBrand.name,
    description: sitePages.home.description, isPartOf: { '@id': website['@id'] },
  })
}

export function serializeGraph(data: ReturnType<typeof graph>, previewOrigin?: string) {
  // Only directory identities follow the preview canonical. Leave source URLs and free text intact.
  return JSON.stringify(data, (key, value) => {
    if (previewOrigin && (key === '@id' || key === 'url' || key === 'item')
      && typeof value === 'string' && value.startsWith(siteBrand.canonicalOrigin + '/')) {
      return previewOrigin + value.slice(siteBrand.canonicalOrigin.length)
    }
    return value
  }).replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}
