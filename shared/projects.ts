export const projectCategories = [
  'Developer Tools',
  'AI & Agents',
  'Web Apps',
  'Mobile Apps',
  'Design',
] as const

export const projectStages = ['Building', 'Launched', 'Experiment'] as const

export const projectKinds = ['SaaS', 'Web App', 'CLI', 'Extension', 'Desktop'] as const

export const projectSorts = ['published', 'name', 'name_desc'] as const

export const submissionStatuses = ['pending', 'approved', 'rejected'] as const

export type ProjectCategory = (typeof projectCategories)[number]
export type ProjectStage = (typeof projectStages)[number]
export type ProjectKind = (typeof projectKinds)[number]
export type ProjectSort = (typeof projectSorts)[number]
export type SubmissionStatus = (typeof submissionStatuses)[number]

/** Ownership verification is independent of publication, stage and builder links. */
export type ClaimStatus = 'claimed' | 'unclaimed'

export const PROJECT_PAGE_SIZE_DEFAULT = 12
export const PROJECT_PAGE_SIZE_MAX = 50
export const PROJECT_SEARCH_MAX = 80
export const PROJECT_NAME_MAX = 80
export const PROJECT_TAGLINE_MAX = 140
export const PROJECT_DESCRIPTION_MAX = 2000

const TRACKING_QUERY_KEYS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
])

export class ProjectUrlError extends Error {
  constructor() {
    super('INVALID_PROJECT_URL')
    this.name = 'ProjectUrlError'
  }
}

export interface ProjectBuilderPublic {
  id: string
  slug: string
  name: string
  avatarUrl: string | null
}

export interface ProjectPublic {
  id: string
  slug: string
  name: string
  websiteUrl: string
  tagline: string | null
  description: string | null
  logoUrl: string | null
  previewImageUrl: string | null
  category: ProjectCategory
  kind: ProjectKind | null
  stage: ProjectStage
  isOpenSource: boolean
  /** First directory publication. A restored legacy record may lack this evidence. */
  publishedAt: string | null
  updatedAt: string
  /** Derived from a current management grant, independent of public attribution. */
  claimStatus: ClaimStatus
  builders: ProjectBuilderPublic[]
  /** A reviewed byline can remain public without a profile. */
  credit?: { id: string, name: string, sourceUrl: string | null }
}

export interface PublishedCatalogStats {
  projects: number
  openSource: number
  builders: number
  launchesThisWeek: number
}

export interface ProjectListData {
  projects: ProjectPublic[]
  page: number
  pageSize: number
  total: number
  pageCount: number
  catalog: PublishedCatalogStats
}

export type ProjectListResponse =
  | { success: true, data: ProjectListData }
  | { success: false, data: null, code: string }

export type ProjectDetailResponse =
  | { success: true, data: ProjectPublic }
  | { success: false, data: null, code: string }

export interface ProjectListQuery {
  page: number
  pageSize: number
  sort: ProjectSort
  category?: ProjectCategory
  stage?: ProjectStage
  q?: string
}

export type ProjectQueryParseResult =
  | { ok: true, query: ProjectListQuery }
  | { ok: false }

function isListed<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

function isTrackingQueryKey(key: string): boolean {
  const normalized = key.toLowerCase()
  return normalized.startsWith('utm_') || TRACKING_QUERY_KEYS.has(normalized)
}

/**
 * Canonical project address for deduplication.
 * Keeps path case, query value case, and a leading www label.
 * Drops fragments, default ports, trailing slashes, and tracking parameters.
 */
export function normalizeProjectUrl(input: string): string {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new ProjectUrlError()
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ProjectUrlError()
  if (url.username || url.password || !url.hostname) throw new ProjectUrlError()

  let path = url.pathname
  if (path.length > 1) path = path.replace(/\/+$/, '')
  if (!path) path = '/'

  const entries = [...url.searchParams.entries()]
    .filter(([key]) => !isTrackingQueryKey(key))
    .sort((left, right) => {
      if (left[0] === right[0]) return left[1] < right[1] ? -1 : left[1] > right[1] ? 1 : 0
      return left[0] < right[0] ? -1 : 1
    })
  const params = new URLSearchParams()
  for (const [key, value] of entries) params.append(key, value)
  const search = params.toString()

  return `${url.origin}${path}${search ? `?${search}` : ''}`
}

export function projectSearchPattern(query: string): string {
  const escaped = query.toLowerCase().replace(/[\\%_]/g, character => `\\${character}`)
  return `%${escaped}%`
}

export function formatProjectPublishedAt(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso))
}

function optionalString(input: object, key: string): { ok: true, value?: string } | { ok: false } {
  if (!Object.hasOwn(input, key)) return { ok: true }
  const value = (input as Record<string, unknown>)[key]
  if (typeof value !== 'string') return { ok: false }
  return { ok: true, value }
}

function parseBoundedInteger(value: string | undefined, fallback: number, max: number): number | null {
  if (value === undefined || value === '') return fallback
  if (!/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return null
  return parsed
}

export function parseProjectListQuery(input: object): ProjectQueryParseResult {
  const pageRaw = optionalString(input, 'page')
  const pageSizeRaw = optionalString(input, 'pageSize')
  const sortRaw = optionalString(input, 'sort')
  const categoryRaw = optionalString(input, 'category')
  const stageRaw = optionalString(input, 'stage')
  const qRaw = optionalString(input, 'q')
  if (!pageRaw.ok || !pageSizeRaw.ok || !sortRaw.ok || !categoryRaw.ok || !stageRaw.ok || !qRaw.ok) {
    return { ok: false }
  }

  const page = parseBoundedInteger(pageRaw.value, 1, Number.MAX_SAFE_INTEGER)
  const pageSize = parseBoundedInteger(pageSizeRaw.value, PROJECT_PAGE_SIZE_DEFAULT, PROJECT_PAGE_SIZE_MAX)
  if (page === null || pageSize === null) return { ok: false }

  const sortValue = sortRaw.value ?? ''
  const sort: ProjectSort = sortValue === '' ? 'published' : sortValue as ProjectSort
  if (sortValue !== '' && !isListed(projectSorts, sortValue)) return { ok: false }

  let category: ProjectCategory | undefined
  if (categoryRaw.value) {
    if (!isListed(projectCategories, categoryRaw.value)) return { ok: false }
    category = categoryRaw.value
  }

  let stage: ProjectStage | undefined
  if (stageRaw.value) {
    if (!isListed(projectStages, stageRaw.value)) return { ok: false }
    stage = stageRaw.value
  }

  const q = qRaw.value?.trim() ?? ''
  if (q.length > PROJECT_SEARCH_MAX) return { ok: false }

  return {
    ok: true,
    query: {
      page,
      pageSize,
      sort,
      ...(category ? { category } : {}),
      ...(stage ? { stage } : {}),
      ...(q ? { q } : {}),
    },
  }
}
