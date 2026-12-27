import { validToken } from '../../../ads/shared/attribution'
import { getDatabase } from '../../database/client'
import { revokeAttribution } from '../../services/ads'
import { assertJsonWrite, readLimitedJson } from '../../utils/request-guards'

// This endpoint only invalidates an opaque consent token. No event input.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const request = event.context.cloudflare?.request
  const origin = (request ? new URL(request.url) : getRequestURL(event)).origin
  if (getRequestHeader(event, 'origin') !== origin) throw createError({ statusCode: 403 })
  let token: unknown
  try {
    assertJsonWrite(event)
    token = (await readLimitedJson(event, 128) as { token?: unknown })?.token
  }
  catch { throw createError({ statusCode: 400 }) }
  if (!validToken(token)) throw createError({ statusCode: 400 })
  await revokeAttribution(getDatabase(event), token)
  return { success: true }
})
