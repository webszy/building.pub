import { email } from 'zod/mini'
import { parseHttpUrl } from './submissions.ts'

export const NOTIFICATION_EMAIL_MAX = 254
const mailbox = email()

export function isNotificationEmail(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > NOTIFICATION_EMAIL_MAX || /\s/.test(value)) return false
  const separator = value.indexOf('@')
  return separator > 0 && separator <= 64 && mailbox.safeParse(value).success
    && validDomain(value.slice(separator + 1))
}

function validDomain(host: string): boolean {
  const labels = host.split('.')
  return host.length <= 253 && labels.length > 1 && !/^\d+$/.test(labels.at(-1)!)
    && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

// Public evidence is a review link only. Never fetch the supplied URL here.
// Mirror the metadata guard's local names and IP aliases. Fixtures may use .example.
const blockedDomains = [
  'localhost', 'local', 'internal', 'localdomain', 'intranet', 'lan', 'home.arpa', 'metadata.goog',
  'nip.io', 'sslip.io', 'xip.io', 'localtest.me', 'lvh.me', 'vcap.me', 'onion', 'test', 'invalid',
]

export function isContactSourceUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\/[^@/?#]/.test(value) || !parseHttpUrl(value)
    || /[\s\\]|\p{Cc}|%0[ad]/iu.test(value)) return false
  const url = new URL(value)
  const host = url.hostname.replace(/\.$/, '')
  return url.port !== '0' && validDomain(host)
    && !blockedDomains.some(domain => host === domain || host.endsWith('.' + domain))
}
