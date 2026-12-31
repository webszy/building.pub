import type { BuilderPublic, BuilderType } from '~~/shared/builders'

export const builderFilters = [
  { label: 'All', value: 'all' },
  { label: 'People', value: 'Person' },
  { label: 'Teams', value: 'Team' },
  { label: 'Companies', value: 'Company' },
  { label: 'Organizations', value: 'Organization' },
] as const satisfies ReadonlyArray<{ label: string, value: BuilderType | 'all' }>

export const visibleProjectLimit = 5

// Slugs are public and stable across both SSR and client-side sorting.
export function builderCover(slug: string) {
  let hash = 0
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `/media/builders/cover-${hash % 9 + 1}.webp`
}

export function profileLinks(builder: BuilderPublic) {
  return [
    { title: 'Website', href: builder.websiteUrl, icon: 'i-lucide-globe' },
    { title: 'GitHub', href: builder.githubUrl, icon: 'i-lucide-github' },
    { title: 'X', href: builder.xUrl, icon: 'i-lucide-at-sign' },
    { title: 'LinkedIn', href: builder.linkedinUrl, icon: 'i-lucide-linkedin' },
  ].filter((link): link is typeof link & { href: string } => !!link.href && /^https?:\/\//i.test(link.href))
}
