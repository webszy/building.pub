export const metadataErrorCodes = [
  'INVALID_URL',
  'PAYLOAD_TOO_LARGE',
  'BLOCKED_URL',
  'FETCH_FAILED',
  'FETCH_TIMEOUT',
  'UNSUPPORTED_CONTENT',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'EXTRACTION_FAILED',
] as const

export type MetadataErrorCode = (typeof metadataErrorCodes)[number]

export const METADATA_ERROR_STATUS: Record<MetadataErrorCode, number> = {
  INVALID_URL: 400,
  PAYLOAD_TOO_LARGE: 413,
  BLOCKED_URL: 400,
  FETCH_FAILED: 502,
  FETCH_TIMEOUT: 504,
  UNSUPPORTED_CONTENT: 415,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  EXTRACTION_FAILED: 422,
}

const METADATA_ERROR_MESSAGE: Record<MetadataErrorCode, string> = {
  INVALID_URL: 'Enter a valid http or https website URL.',
  PAYLOAD_TOO_LARGE: 'Request body exceeds the allowed size.',
  BLOCKED_URL: 'This website address cannot be fetched.',
  FETCH_FAILED: 'Unable to fetch website metadata.',
  FETCH_TIMEOUT: 'Unable to fetch website metadata.',
  UNSUPPORTED_CONTENT: 'This page is not an HTML document.',
  RATE_LIMITED: 'Too many metadata requests. Try again later.',
  SERVICE_UNAVAILABLE: 'Metadata extraction is temporarily unavailable.',
  EXTRACTION_FAILED: 'Unable to read website metadata.',
}

export class MetadataError extends Error {
  readonly code: MetadataErrorCode

  constructor(code: MetadataErrorCode) {
    super(code)
    this.name = 'MetadataError'
    this.code = code
  }
}

export interface MetadataErrorBody {
  success: false
  error: {
    code: MetadataErrorCode
    message: string
  }
}

export function metadataErrorBody(code: MetadataErrorCode): MetadataErrorBody {
  return {
    success: false,
    error: {
      code,
      message: METADATA_ERROR_MESSAGE[code],
    },
  }
}
