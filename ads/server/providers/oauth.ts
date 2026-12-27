export type Credentials =
  | { mode: 'oauth2', token: string }
  | { mode: 'oauth1', token: string, tokenSecret: string, key: string, secret: string }

export function credentials(env: Record<string, unknown>): Credentials | undefined {
  const value = (name: string) => {
    const input = env[name]
    return typeof input === 'string' && /^[!-~]+$/.test(input) ? input : ''
  }
  const token = env.NUXT_X_CONVERSION_API_ACCESS_TOKEN === undefined
    ? value('X_CAPI_ACCESS_TOKEN')
    : value('NUXT_X_CONVERSION_API_ACCESS_TOKEN')
  if (!token) return
  const mode = env.X_CAPI_AUTH || 'oauth2'
  if (mode === 'oauth2') return { mode, token }
  const key = value('X_CAPI_CONSUMER_KEY')
  const secret = value('X_CAPI_CONSUMER_SECRET')
  const tokenSecret = value('X_CAPI_ACCESS_TOKEN_SECRET')
  if (mode === 'oauth1' && key && secret && tokenSecret) return { mode, key, secret, token, tokenSecret }
}

const encode = (value: string) => encodeURIComponent(value)
  .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())

// Endpoint has no query parameters. RFC 5849 excludes JSON entity bodies.
export async function authorization(auth: Credentials, endpoint: string) {
  if (auth.mode === 'oauth2') return 'Bearer ' + auth.token
  const fields: Record<string, string> = {
    oauth_consumer_key: auth.key,
    oauth_nonce: crypto.randomUUID().replaceAll('-', ''),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: auth.token,
    oauth_version: '1.0',
  }
  const normalized = Object.keys(fields).sort().map(k => k + '=' + encode(fields[k]!)).join('&')
  const base = ['POST', endpoint, normalized].map(encode).join('&')
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', bytes.encode(encode(auth.secret) + '&' + encode(auth.tokenSecret)),
    { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, bytes.encode(base))
  fields.oauth_signature = btoa(String.fromCharCode(...new Uint8Array(signature)))
  return 'OAuth ' + Object.entries(fields).map(([k, v]) => `${k}="${encode(v)}"`).join(', ')
}
