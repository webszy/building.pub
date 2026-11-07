import { enforceMetadataRateLimit, extractWebsiteMetadata, parseMetadataRequestBody, METADATA_REQUEST_BODY_MAX_BYTES, type MetadataRateLimiter } from '../../services/metadata'
import { DirectoryError } from '../../utils/directory-error'
import { MetadataError, metadataErrorBody, METADATA_ERROR_STATUS } from '../../utils/metadata/errors'
import { readLimitedJson } from '../../utils/request-guards'

type ServerEvent = Parameters<typeof getRequestURL>[0]

interface CloudflareEnv {
  METADATA_RATE_LIMITER?: MetadataRateLimiter
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  try {
    const ip = getHeader(event, 'cf-connecting-ip')
    const key = typeof ip === 'string' && ip.trim().length > 0 ? ip.trim() : 'unknown'
    await enforceMetadataRateLimit(readRateLimiter(event), `metadata-extract:${key}`)

    let body: unknown
    try {
      body = await readLimitedJson(event, METADATA_REQUEST_BODY_MAX_BYTES)
    } catch (error) {
      if (error instanceof DirectoryError) {
        if (error.code === 'PAYLOAD_TOO_LARGE') throw new MetadataError('PAYLOAD_TOO_LARGE')
        if (error.code === 'INVALID_BODY') throw new MetadataError('INVALID_URL')
      }
      throw error
    }

    const data = await extractWebsiteMetadata(parseMetadataRequestBody(body))
    return { success: true as const, data }
  } catch (error) {
    const metadataError = error instanceof MetadataError
      ? error
      : new MetadataError('EXTRACTION_FAILED')
    if (!(error instanceof MetadataError)) {
      console.error('[api/metadata/extract] EXTRACTION_FAILED')
    }
    setResponseStatus(event, METADATA_ERROR_STATUS[metadataError.code])
    return metadataErrorBody(metadataError.code)
  }
})

function readRateLimiter(event: ServerEvent): MetadataRateLimiter | null {
  const env = (event.context as { cloudflare?: { env?: CloudflareEnv } }).cloudflare?.env
  const limiter = env?.METADATA_RATE_LIMITER
  if (!limiter || typeof limiter.limit !== 'function') return null
  return limiter
}
