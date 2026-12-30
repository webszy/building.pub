import { ensureLocalUser, findLocalUserByClerkId, verifyClerkUser, type LocalUser } from '../services/users'
import { DirectoryError } from './directory-error'
import { sessionClerkUserId } from './admin-access'

type ServerEvent = Parameters<typeof getRequestURL>[0]

/** Admin authority comes from the D1 users.role column, never from the request body. */
export async function requireAdmin(event: ServerEvent): Promise<LocalUser> {
  const clerkUserId = sessionClerkUserId(event)
  if (!clerkUserId) throw new DirectoryError('UNAUTHORIZED')

  const existing = await findLocalUserByClerkId(event, clerkUserId)
  const user = existing ?? await ensureLocalUser(event)
  if (user.disabledAt != null || user.role !== 'admin') throw new DirectoryError('FORBIDDEN')
  if (existing && (event.web?.request?.method ?? event.method) === 'POST') {
    await verifyClerkUser(event, user.clerkUserId)
  }
  return user
}
