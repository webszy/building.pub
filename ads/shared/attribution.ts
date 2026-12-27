export const attributionCookie = '__Host-bp_attribution'
export const retention = 7 * 86400 * 1000
export const keys = ['twclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const
type Field = typeof keys[number]
export type Attribution = Partial<Record<Field, string>> & { token: string, expires: number }

export function validField(name: string, value: string) {
  if (name === 'twclid') return /^[a-zA-Z0-9_-]{1,256}$/.test(value)
  return keys.some(key => key === name) && /^[\p{L}\p{N}_. +~-]{1,80}$/u.test(value)
}

export function validToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)
}

export function parseAttribution(raw?: string, now = Date.now()): Attribution | undefined {
  if (!raw || raw.length > 2048) return
  try {
    const data = JSON.parse(raw)
    if (!validToken(data.token) || !Number.isSafeInteger(data.expires)
      || data.expires <= now || data.expires > now + retention + 60000) return
    const result: Attribution = { token: data.token, expires: data.expires }
    for (const key of keys) {
      if (typeof data[key] === 'string' && validField(key, data[key])) result[key] = data[key]
    }
    return result
  }
  catch { return }
}
