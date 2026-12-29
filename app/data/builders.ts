import { builderTypes, type BuilderPublic } from '~~/shared/builders'

export type BuilderSort = 'recent' | 'name-asc' | 'name-desc' | 'projects'

export const builderFilters = [
  { label: 'All Builders', value: 'all' },
  ...builderTypes.map(type => ({ label: type, value: type })),
] as const

export function profileLinks(builder: BuilderPublic) {
  return [
    { title: 'Website', href: builder.websiteUrl, icon: 'i-lucide-globe' },
    { title: 'GitHub', href: builder.githubUrl, icon: 'i-lucide-github' },
    { title: 'X', href: builder.xUrl, icon: 'i-lucide-at-sign' },
    { title: 'LinkedIn', href: builder.linkedinUrl, icon: 'i-lucide-linkedin' },
  ].filter((link): link is typeof link & { href: string } => !!link.href && /^https?:\/\//i.test(link.href))
}
