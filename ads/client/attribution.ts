import { attributionCookie, keys, parseAttribution, retention, validField, type Attribution } from '../shared/attribution'

export class AttributionManager {
  private read() {
    const entry = document.cookie.split('; ').find(pair => pair.startsWith(attributionCookie + '='))
    return entry ? parseAttribution(decodeURIComponent(entry.slice(attributionCookie.length + 1))) : undefined
  }

  capture(search: string, granted: boolean): Attribution | undefined {
    if (!granted || typeof document === 'undefined') return
    try {
      const prior = this.read()
      const params = new URLSearchParams(search)
      const fields: Partial<Record<typeof keys[number], string>> = {}
      for (const key of keys) {
        const value = params.get(key)
        if (value && validField(key, value)) fields[key] = value
      }
      if (!Object.keys(fields).length) return prior
      // Keep a real click through internal links, without extending its lifetime.
      const newClick = fields.twclid && fields.twclid !== prior?.twclid
      const result: Attribution = {
        ...(newClick ? {} : prior), ...fields,
        token: prior?.token ?? crypto.randomUUID(),
        expires: newClick || !prior ? Date.now() + retention : prior.expires,
      }
      const encoded = encodeURIComponent(JSON.stringify(result))
      if (encoded.length > 3600) return prior
      const ttl = Math.floor((result.expires - Date.now()) / 1000)
      document.cookie = `${attributionCookie}=${encoded}; Path=/; Secure; SameSite=Lax; Max-Age=${ttl}`
      return result
    }
    catch { return }
  }

  clear() {
    if (typeof document === 'undefined') return
    try {
      const token = this.read()?.token
      document.cookie = `${attributionCookie}=; Path=/; Secure; SameSite=Lax; Max-Age=0`
      return token
    }
    catch { return }
  }
}
