import type { BuilderPublic } from './builders'
import type { ProjectPublic } from './projects'
import { siteBrand, absoluteSiteUrl } from './site'
import { parseHttpUrl } from './submissions'

export function plain(value: string | null, limit = 180) {
  const text = (value ?? '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>|[<>\p{Cc}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim()
  const chars = Array.from(text)
  if (chars.length <= limit) return text
  const prefix = chars.slice(0, limit).join('')
  const end = Math.max(prefix.lastIndexOf(' '), prefix.lastIndexOf('。'), prefix.lastIndexOf('. '))
  return (end > limit / 2 ? prefix.slice(0, end) : prefix).trimEnd() + '…'
}

export const defaultImage = absoluteSiteUrl(siteBrand.ogImagePath)
function shareImage(input: string | null) {
  if (!input || !parseHttpUrl(input)) return defaultImage
  const url = new URL(input)
  return url.protocol === 'https:' && !url.search && !url.hash ? url.href : defaultImage
}

export function productMeta(project: Pick<ProjectPublic, 'slug' | 'name' | 'tagline' | 'description' | 'previewImageUrl'> | null) {
  if (!project) return { title: 'Project unavailable · building.pub', robots: 'noindex, nofollow', unavailable: true }
  const name = plain(project.name, 80) || 'Project'
  const line = plain(project.tagline, 90)
  return {
    title: [name, line].filter(Boolean).join(' — ') + ' · building.pub',
    description: plain(project.description) || plain(project.tagline) || name + ' on building.pub',
    path: '/product/' + project.slug, image: shareImage(project.previewImageUrl),
  }
}

export function builderMeta(profile: BuilderPublic | null) {
  if (!profile) return { title: 'Builder unavailable · building.pub', robots: 'noindex, nofollow', unavailable: true }
  const name = plain(profile.name, 80) || 'Builder'
  return {
    title: name + ' — Builder on building.pub',
    description: plain([profile.headline, profile.bio].filter(Boolean).join(' · ')) || 'Public projects by ' + name,
    path: '/builder/' + profile.slug, image: shareImage(profile.avatarUrl),
  }
}
