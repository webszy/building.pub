import { AppError } from './errors'

type ServerEvent = Parameters<typeof getRequestURL>[0]

export const directoryErrorCodes = [
  'INVALID_BODY',
  'INVALID_URL',
  'INVALID_PROJECT',
  'INVALID_QUERY',
  'PAYLOAD_TOO_LARGE',
  'ALREADY_PENDING',
  'ALREADY_PUBLISHED',
  'URL_TAKEN',
  'SLUG_TAKEN',
  'BUILDER_CONFLICT',
  'NO_PUBLIC_PROJECT',
  'NOT_PENDING',
  'STALE_REVISION',
  'NOT_FOUND',
  'RATE_LIMITED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const

export type DirectoryErrorCode = (typeof directoryErrorCodes)[number]

const DIRECTORY_ERROR_STATUS: Record<DirectoryErrorCode, number> = {
  INVALID_BODY: 400,
  INVALID_URL: 400,
  INVALID_PROJECT: 400,
  INVALID_QUERY: 400,
  PAYLOAD_TOO_LARGE: 413,
  ALREADY_PENDING: 409,
  ALREADY_PUBLISHED: 409,
  URL_TAKEN: 409,
  SLUG_TAKEN: 409,
  BUILDER_CONFLICT: 409,
  NO_PUBLIC_PROJECT: 409,
  NOT_PENDING: 409,
  STALE_REVISION: 409,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  FORBIDDEN: 403,
  UNAUTHORIZED: 401,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
}

export class DirectoryError extends Error {
  readonly code: DirectoryErrorCode

  constructor(code: DirectoryErrorCode) {
    super(code)
    this.name = 'DirectoryError'
    this.code = code
  }
}

export function sendDirectoryError(event: ServerEvent, code: DirectoryErrorCode) {
  if (code === 'RATE_LIMITED') setResponseHeader(event, 'retry-after', 60)
  setResponseStatus(event, DIRECTORY_ERROR_STATUS[code])
  return { success: false as const, data: null, code }
}

function errorText(error: unknown): string {
  const parts: string[] = []
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    if (!(current instanceof Error)) break
    parts.push(current.message)
    current = current.cause
  }
  return parts.join('\n')
}

export function directoryErrorFromDatabase(error: unknown, fallback: DirectoryErrorCode): DirectoryError {
  if (error instanceof DirectoryError) return error
  const text = errorText(error)
  if (text.includes('web_authority') || text.includes('NOT NULL constraint failed: submission_rate_limits.bucket_key')) return new DirectoryError('FORBIDDEN')
  if (text.includes('submission_rate_limits_count_check')) return new DirectoryError('RATE_LIMITED')
  if (text.includes('approve_incomplete')) return new DirectoryError('NOT_PENDING')
  if (text.includes('NOT NULL constraint failed: builder_submissions.id')) return new DirectoryError('BUILDER_CONFLICT')
  if (text.includes('NOT NULL constraint failed: submissions.id')) return new DirectoryError('ALREADY_PENDING')
  if (text.includes('project_builders.project_id')) return new DirectoryError('BUILDER_CONFLICT')
  if (text.includes('builder_submissions.slug')) return new DirectoryError('BUILDER_CONFLICT')
  if (text.includes('builders.slug')) return new DirectoryError('SLUG_TAKEN')
  if (text.includes('projects.slug')) return new DirectoryError('SLUG_TAKEN')
  if (text.includes('projects.normalized_url')) return new DirectoryError('URL_TAKEN')
  if (text.includes('submissions.normalized_url')) return new DirectoryError('ALREADY_PENDING')
  if (text.includes('CHECK constraint')) return new DirectoryError(fallback)
  return new DirectoryError('INTERNAL_ERROR')
}

export function handleDirectoryError(event: ServerEvent, error: unknown) {
  if (error instanceof DirectoryError) return sendDirectoryError(event, error.code)
  if (error instanceof AppError && error.code === 'UNAUTHORIZED') {
    return sendDirectoryError(event, 'UNAUTHORIZED')
  }
  if (error instanceof AppError && error.code === 'SERVICE_UNAVAILABLE') {
    return sendDirectoryError(event, 'SERVICE_UNAVAILABLE')
  }
  if (error instanceof AppError && error.code === 'INTERNAL_ERROR') {
    const mapped = directoryErrorFromDatabase(error.cause ?? error, 'INTERNAL_ERROR')
    if (mapped.code !== 'INTERNAL_ERROR') return sendDirectoryError(event, mapped.code)
  }

  console.error('[directory] Request failed')
  return sendDirectoryError(event, 'INTERNAL_ERROR')
}
