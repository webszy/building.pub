import { findLocalUserByClerkId, ensureLocalUser } from '../../services/users'
import { AppError } from '../../utils/errors'
import { sessionClerkUserId } from '../../utils/admin-access'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  const clerkUserId = sessionClerkUserId(event)
  if (!clerkUserId) return { signedIn: false, admin: false }

  try {
    const existing = await findLocalUserByClerkId(event, clerkUserId)
    const user = existing ?? await ensureLocalUser(event)
    if (user.disabledAt != null) return { signedIn: false, admin: false }
    return { signedIn: true, admin: user.role === 'admin' }
  }
  catch (error) {
    if (error instanceof AppError && error.code === 'UNAUTHORIZED') {
      return { signedIn: false, admin: false }
    }
    throw error
  }
})
