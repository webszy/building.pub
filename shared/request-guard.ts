export type CookieWriteDecision = 'ok' | 'invalid_body' | 'forbidden'

/**
 * Browser cookie writes must be same-origin JSON.
 * Non-browser clients may omit Origin when Sec-Fetch-Site is absent.
 */
export function assessCookieWrite(input: {
  contentType: string | null
  origin: string | null
  fetchSite: string | null
  requestHost: string
}): CookieWriteDecision {
  const contentType = input.contentType?.toLowerCase() ?? ''
  if (!contentType.includes('application/json')) return 'invalid_body'
  if (input.fetchSite === 'cross-site') return 'forbidden'

  if (input.origin) {
    try {
      if (new URL(input.origin).host !== input.requestHost) return 'forbidden'
    }
    catch {
      return 'forbidden'
    }
    return 'ok'
  }

  if (input.fetchSite && input.fetchSite !== 'same-origin' && input.fetchSite !== 'none') {
    return 'forbidden'
  }

  return 'ok'
}
