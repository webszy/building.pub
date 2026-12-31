import type { ClaimStatus, ProjectBuilderPublic, ProjectPublic } from './projects'

export const builderTypes = ['Person', 'Team', 'Company', 'Organization'] as const
export type BuilderType = (typeof builderTypes)[number]
export const builderSorts = ['recent', 'name-asc', 'name-desc', 'projects'] as const
export type BuilderSort = (typeof builderSorts)[number]
export const BUILDER_PAGE_SIZE = 12
export const BUILDER_SEARCH_MAX = 140

export interface BuilderPublic extends ProjectBuilderPublic {
  type: BuilderType | null
  headline: string | null
  bio: string | null
  websiteUrl: string | null
  githubUrl: string | null
  xUrl: string | null
  linkedinUrl: string | null
  /** First directory publication. A restored legacy record may lack this evidence. */
  publishedAt: string | null
  updatedAt: string
  claimStatus: ClaimStatus
  projectCount: number
}

export interface BuilderDetail extends BuilderPublic {
  projects: ProjectPublic[]
}

export interface BuilderDirectoryEntry extends BuilderPublic {
  projects: Pick<ProjectPublic, 'id' | 'slug' | 'name' | 'logoUrl'>[]
}

export type BuilderDirectoryResponse =
  | { success: true, data: { builders: BuilderDirectoryEntry[], total: number, projectCount: number, page: number } }
  | { success: false, data: null, code: string }

export type BuilderListResponse =
  | { success: true, data: { builders: BuilderPublic[], total: number, projectCount: number } }
  | { success: false, data: null, code: string }

export type BuilderDetailResponse =
  | { success: true, data: BuilderDetail }
  | { success: false, data: null, code: string }

export type BuilderProfile = Pick<BuilderPublic, 'name' | 'slug'> & Partial<Pick<BuilderPublic,
  'type' | 'headline' | 'bio' | 'avatarUrl' | 'websiteUrl' | 'githubUrl' | 'xUrl' | 'linkedinUrl'>>

export function identityLinks(profile: Partial<BuilderProfile>) {
  const links: string[] = []
  for (const raw of [profile.websiteUrl, profile.githubUrl, profile.xUrl, profile.linkedinUrl]) {
    if (!raw) continue
    try {
      const url = new URL(raw)
      const host = url.host.toLowerCase().replace(/^www\./, '').replace(/^twitter\.com$/, 'x.com')
      const path = url.pathname.replace(/\/+$/, '')
      const social = ['github.com', 'x.com', 'linkedin.com'].includes(host)
      if (social && !path) continue
      links.push(host + (social ? path.toLowerCase() : path))
    } catch {
      // An incomplete URL while editing a draft is not a match.
    }
  }
  return links
}
