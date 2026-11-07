import {
  normalizeProjectUrl,
  ProjectUrlError,
  projectCategories,
  projectKinds,
  projectStages,
  submissionStatuses,
  type ProjectCategory,
  type ProjectKind,
  type ProjectStage,
  type SubmissionStatus,
} from './projects.ts'

export const SUBMISSION_URL_MAX = 2000
export const SUBMISSION_BODY_MAX = 8_192
export const REVIEW_BODY_MAX = 16_384
export const ADMIN_PAGE_SIZE_DEFAULT = 20
export const ADMIN_PAGE_SIZE_MAX = 50
export const SUBMISSION_IP_LIMIT = 8
export const SUBMISSION_IP_WINDOW_SECONDS = 10 * 60
export const SUBMISSION_GLOBAL_LIMIT = 60
export const SUBMISSION_GLOBAL_WINDOW_SECONDS = 60 * 60

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface ProjectDraft {
  name: string
  slug: string
  websiteUrl: string
  normalizedUrl: string
  tagline: string | null
  description: string | null
  logoUrl: string | null
  previewImageUrl: string | null
  category: ProjectCategory
  kind: ProjectKind | null
  stage: ProjectStage
  isOpenSource: boolean
}

export interface SubmissionPublic {
  id: string
  url: string
  normalizedUrl: string
  status: SubmissionStatus
  projectId: string | null
  submittedAt: string
  reviewedAt: string | null
}

export interface SubmissionListData {
  submissions: SubmissionPublic[]
  page: number
  pageSize: number
  total: number
  pageCount: number
  counts: Record<SubmissionStatus, number>
}

export type SubmissionCreateResult =
  | { ok: true, projectUrl: string }
  | { ok: false, code: 'INVALID_BODY' | 'INVALID_URL' }

export type ProjectDraftResult =
  | { ok: true, draft: ProjectDraft }
  | { ok: false, code: 'INVALID_PROJECT' }

export type SubmissionListQueryResult =
  | { ok: true, query: { page: number, pageSize: number, status: SubmissionStatus } }
  | { ok: false }

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}

function isListed<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

export function slugFromName(name: string): string | null {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')

  if (!SLUG_PATTERN.test(slug)) return null
  return slug
}

export function isProjectSlug(value: string): boolean {
  return value.length >= 1 && value.length <= 80 && SLUG_PATTERN.test(value)
}

/** Accepts an http(s) URL without rewriting its query string. */
export function parseHttpUrl(input: string, max = SUBMISSION_URL_MAX): string | null {
  const value = input.trim()
  if (value.length < 1 || value.length > max) return null

  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password || !url.hostname) return null
    return value
  }
  catch {
    return null
  }
}

export function parseSubmissionBody(input: unknown): SubmissionCreateResult {
  if (!isRecord(input) || typeof input.projectUrl !== 'string') {
    return { ok: false, code: 'INVALID_BODY' }
  }

  const projectUrl = input.projectUrl.trim()
  if (projectUrl.length < 1 || projectUrl.length > SUBMISSION_URL_MAX) {
    return { ok: false, code: 'INVALID_URL' }
  }

  try {
    const normalized = normalizeProjectUrl(projectUrl)
    if (normalized.length > SUBMISSION_URL_MAX) return { ok: false, code: 'INVALID_URL' }
  }
  catch (error) {
    if (error instanceof ProjectUrlError) return { ok: false, code: 'INVALID_URL' }
    throw error
  }

  return { ok: true, projectUrl }
}

function optionalText(
  record: Record<string, unknown>,
  key: string,
  max: number,
): { ok: true, value: string | null } | { ok: false } {
  if (!Object.hasOwn(record, key) || record[key] === null) return { ok: true, value: null }
  if (typeof record[key] !== 'string') return { ok: false }
  const value = record[key].trim()
  if (!value) return { ok: true, value: null }
  if (value.length > max) return { ok: false }
  return { ok: true, value }
}

function optionalHttpUrl(
  record: Record<string, unknown>,
  key: string,
): { ok: true, value: string | null } | { ok: false } {
  const text = optionalText(record, key, SUBMISSION_URL_MAX)
  if (!text.ok) return text
  if (text.value === null) return text
  const url = parseHttpUrl(text.value)
  if (!url) return { ok: false }
  return { ok: true, value: url }
}

export function parseProjectDraft(input: unknown): ProjectDraftResult {
  if (!isRecord(input)) return { ok: false, code: 'INVALID_PROJECT' }

  if (typeof input.name !== 'string') return { ok: false, code: 'INVALID_PROJECT' }
  const name = input.name.trim()
  if (name.length < 1 || name.length > 80) return { ok: false, code: 'INVALID_PROJECT' }

  let slug: string | null
  if (!Object.hasOwn(input, 'slug') || input.slug === null || input.slug === '') {
    slug = slugFromName(name)
  }
  else if (typeof input.slug !== 'string') {
    return { ok: false, code: 'INVALID_PROJECT' }
  }
  else {
    slug = input.slug.trim().toLowerCase()
    if (!isProjectSlug(slug)) return { ok: false, code: 'INVALID_PROJECT' }
  }
  if (!slug) return { ok: false, code: 'INVALID_PROJECT' }

  if (typeof input.websiteUrl !== 'string') return { ok: false, code: 'INVALID_PROJECT' }
  const websiteUrl = input.websiteUrl.trim()
  if (websiteUrl.length < 1 || websiteUrl.length > SUBMISSION_URL_MAX) {
    return { ok: false, code: 'INVALID_PROJECT' }
  }
  let normalizedUrl: string
  try {
    normalizedUrl = normalizeProjectUrl(websiteUrl)
  }
  catch (error) {
    if (error instanceof ProjectUrlError) return { ok: false, code: 'INVALID_PROJECT' }
    throw error
  }
  if (normalizedUrl.length > SUBMISSION_URL_MAX) return { ok: false, code: 'INVALID_PROJECT' }

  const tagline = optionalText(input, 'tagline', 140)
  const description = optionalText(input, 'description', 2000)
  const logoUrl = optionalHttpUrl(input, 'logoUrl')
  const previewImageUrl = optionalHttpUrl(input, 'previewImageUrl')
  if (!tagline.ok || !description.ok || !logoUrl.ok || !previewImageUrl.ok) {
    return { ok: false, code: 'INVALID_PROJECT' }
  }

  if (typeof input.category !== 'string' || !isListed(projectCategories, input.category)) {
    return { ok: false, code: 'INVALID_PROJECT' }
  }
  if (typeof input.stage !== 'string' || !isListed(projectStages, input.stage)) {
    return { ok: false, code: 'INVALID_PROJECT' }
  }

  let kind: ProjectKind | null = null
  if (Object.hasOwn(input, 'kind') && input.kind !== null && input.kind !== '') {
    if (typeof input.kind !== 'string' || !isListed(projectKinds, input.kind)) {
      return { ok: false, code: 'INVALID_PROJECT' }
    }
    kind = input.kind
  }

  if (Object.hasOwn(input, 'isOpenSource') && typeof input.isOpenSource !== 'boolean') {
    return { ok: false, code: 'INVALID_PROJECT' }
  }

  return {
    ok: true,
    draft: {
      name,
      slug,
      websiteUrl,
      normalizedUrl,
      tagline: tagline.value,
      description: description.value,
      logoUrl: logoUrl.value,
      previewImageUrl: previewImageUrl.value,
      category: input.category,
      kind,
      stage: input.stage,
      isOpenSource: input.isOpenSource === true,
    },
  }
}

function parseBoundedInteger(value: string | undefined, fallback: number, max: number): number | null {
  if (value === undefined || value === '') return fallback
  if (!/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return null
  return parsed
}

export function parseSubmissionListQuery(input: object): SubmissionListQueryResult {
  const record = input as Record<string, unknown>
  for (const key of ['page', 'pageSize', 'status']) {
    if (Object.hasOwn(record, key) && typeof record[key] !== 'string') return { ok: false }
  }

  const page = parseBoundedInteger(
    typeof record.page === 'string' ? record.page : undefined,
    1,
    Number.MAX_SAFE_INTEGER,
  )
  const pageSize = parseBoundedInteger(
    typeof record.pageSize === 'string' ? record.pageSize : undefined,
    ADMIN_PAGE_SIZE_DEFAULT,
    ADMIN_PAGE_SIZE_MAX,
  )
  if (page === null || pageSize === null) return { ok: false }
  if (typeof record.status !== 'string' || !isListed(submissionStatuses, record.status)) return { ok: false }

  return { ok: true, query: { page, pageSize, status: record.status } }
}
