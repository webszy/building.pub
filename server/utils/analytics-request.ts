import { automatedTraffic } from '../services/discover'
import { sessionClerkUserId } from './admin-access'
import { findLocalUserByClerkId } from '../services/users'

export async function ignoreActivity(event: Parameters<typeof getRequestURL>[0]) {
  const header = (key: string) => getRequestHeader(event, key)
  if (!header('origin') || automatedTraffic(header('user-agent') ?? '') || header('x-test')
    || header('purpose') || header('sec-purpose') || header('authorization') || import.meta.test) return true
  const user = sessionClerkUserId(event)
  return user && (await findLocalUserByClerkId(event, user))?.role === 'admin'
}
