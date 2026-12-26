import { MetadataError, type MetadataErrorCode } from './errors'

export const METADATA_URL_MAX_LENGTH = 2048

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
])

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.intranet',
  '.lan',
  '.home.arpa',
  '.cluster.local',
  '.nip.io',
  '.sslip.io',
  '.xip.io',
  '.localtest.me',
  '.lvh.me',
  '.vcap.me',
  '.onion',
  '.test',
  '.invalid',
  '.example',
]

export type FetchUrlCheck
  = | { ok: true, url: URL }
    | { ok: false, code: Extract<MetadataErrorCode, 'INVALID_URL' | 'BLOCKED_URL'> }

/**
 * Workers fetch does not expose the resolved address before connecting, so a
 * public hostname that later points at a private or metadata address cannot
 * be rejected here. Literal private addresses and local names are rejected.
 */
export function checkFetchUrl(input: string): FetchUrlCheck {
  if (typeof input !== 'string') return { ok: false, code: 'INVALID_URL' }

  const trimmed = input.trim()
  if (trimmed.length === 0 || trimmed.length > METADATA_URL_MAX_LENGTH || hasControlCharacters(trimmed) || /\s/.test(trimmed)) {
    return { ok: false, code: 'INVALID_URL' }
  }
  if (trimmed.includes('\\')) return { ok: false, code: 'BLOCKED_URL' }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { ok: false, code: 'INVALID_URL' }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, code: 'INVALID_URL' }
  }
  if (url.username !== '' || url.password !== '') return { ok: false, code: 'BLOCKED_URL' }
  if (url.port === '0') return { ok: false, code: 'BLOCKED_URL' }
  if (url.hostname.length === 0) return { ok: false, code: 'INVALID_URL' }

  const hostname = url.hostname.toLowerCase()
  if (isBlockedAddress(hostname)) return { ok: false, code: 'BLOCKED_URL' }

  url.hash = ''
  return { ok: true, url }
}

export function assertFetchTarget(input: string): URL {
  const checked = checkFetchUrl(input)
  if (!checked.ok) throw new MetadataError(checked.code)
  return checked.url
}

/** Resolves a page resource and drops anything that is not a public http(s) URL. */
export function toPublicHttpUrl(value: string, base: URL): string | null {
  const trimmed = value.trim()
  if (trimmed.length === 0 || hasControlCharacters(trimmed) || trimmed.includes('\\')) return null

  let resolved: URL
  try {
    resolved = new URL(trimmed, base)
  } catch {
    return null
  }

  const checked = checkFetchUrl(resolved.href)
  if (!checked.ok || checked.url.href.length > METADATA_URL_MAX_LENGTH) return null
  return checked.url.href
}

export function rootFaviconCandidate(page: URL): string | null {
  return toPublicHttpUrl('/favicon.ico', page)
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

function isBlockedAddress(hostname: string): boolean {
  const ipv4 = parseIpv4(hostname)
  if (ipv4) return isBlockedIpv4(ipv4)

  if (hostname.startsWith('[')) return isBlockedIpv6(hostname)

  let name = hostname
  while (name.endsWith('.')) name = name.slice(0, -1)
  if (name.length === 0 || /^\d+$/.test(name)) return true
  if (BLOCKED_HOSTS.has(name)) return true
  return BLOCKED_SUFFIXES.some(suffix => name === suffix.slice(1) || name.endsWith(suffix))
}

function parseIpv4(hostname: string): [number, number, number, number] | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return null
  const parts = hostname.split('.').map(part => Number(part))
  const p0 = parts[0]
  const p1 = parts[1]
  const p2 = parts[2]
  const p3 = parts[3]
  if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) return null
  if (p0 > 255 || p1 > 255 || p2 > 255 || p3 > 255) return null
  return [p0, p1, p2, p3]
}

function isBlockedIpv4(parts: number[]): boolean {
  const a = parts[0] ?? 0
  const b = parts[1] ?? 0
  const c = parts[2] ?? 0
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  return a >= 224
}

function isBlockedIpv6(hostname: string): boolean {
  const groups = expandIpv6(hostname)
  if (!groups) return true

  const a = groups[0] ?? 0
  const b = groups[1] ?? 0
  const c = groups[2] ?? 0
  const d = groups[3] ?? 0
  const e = groups[4] ?? 0
  const f = groups[5] ?? 0
  const g = groups[6] ?? 0
  const h = groups[7] ?? 0
  if (groups.every(group => group === 0)) return true
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0 && g === 0 && h === 1) return true
  if ((a & 0xffc0) === 0xfe80) return true
  if ((a & 0xfe00) === 0xfc00) return true
  if ((a & 0xff00) === 0xff00) return true
  if (a === 0x2001 && b === 0x0db8) return true
  if (a === 0x0100 && b === 0 && c === 0 && d === 0) return true
  if (a === 0x0064 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) return true
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff) {
    return isBlockedIpv4(embeddedIpv4(g, h))
  }
  if (a === 0x2002) return isBlockedIpv4([(b >> 8) & 255, b & 255, (c >> 8) & 255, c & 255])
  return false
}

function embeddedIpv4(high: number, low: number): number[] {
  return [(high >> 8) & 255, high & 255, (low >> 8) & 255, low & 255]
}

function expandIpv6(hostname: string): number[] | null {
  let host = hostname.toLowerCase()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (host.includes('%')) return null

  const lastColon = host.lastIndexOf(':')
  const tail = lastColon >= 0 ? host.slice(lastColon + 1) : host
  if (tail.includes('.')) {
    const ipv4 = parseIpv4(tail)
    if (!ipv4) return null
    const [p0, p1, p2, p3] = ipv4
    host = `${host.slice(0, lastColon + 1)}${((p0 << 8) | p1).toString(16)}:${((p2 << 8) | p3).toString(16)}`
  }

  const halves = host.split('::')
  if (halves.length > 2) return null
  const left = halves[0] ? halves[0].split(':') : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  if (halves.length === 1 && left.length !== 8) return null
  const missing = 8 - left.length - right.length
  if (missing < 0) return null
  const groups = halves.length === 2
    ? [...left, ...Array.from({ length: missing }, () => '0'), ...right]
    : left
  if (groups.length !== 8) return null

  const parsed: number[] = []
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null
    parsed.push(Number.parseInt(group, 16))
  }
  return parsed
}
