import { projectCategories, type ProjectBuilderPublic, type ProjectPublic, type ProjectStage } from './projects'

export const discoverCategories = [...projectCategories, 'Open Source'] as const
export const discoverTabs = [
  { label: 'For you', value: 'for-you' },
  { label: 'New', value: 'new' },
  { label: 'Trending', value: 'trending' },
  { label: 'Hidden gems', value: 'hidden-gems' },
] as const
export type DiscoverTab = (typeof discoverTabs)[number]['value']
export interface DiscoverFilters {
  category: (typeof discoverCategories)[number] | ''
  stage: ProjectStage | ''
}
export const batchSize = 18
// Detail pages already emit project_view and builder_view for visible listings.
export const publicPageKinds = ['home', 'discover', 'directory', 'builders', 'submit', 'mcp', 'our-vision', 'terms', 'privacy'] as const
export const maxExclusions = 200
export const projectIdPattern = /^[a-zA-Z0-9_-]{1,80}$/

export interface DiscoverProject extends Pick<ProjectPublic, 'id' | 'slug' | 'name' | 'tagline' | 'logoUrl' | 'stage' | 'claimStatus'> {
  category: DiscoverFilters['category']
  coverUrl: string | null
  detailPath?: string
  builder: (ProjectBuilderPublic & { imageClass: string, profilePath?: string, projectCount?: number }) | null
}
