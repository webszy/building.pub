import { isAllowedLoginDestination, resolveLoginDestination } from '../../../shared/login-redirect'
import { recordConversion } from '../../services/ads'
import { syncLocalUser } from '../../services/users'
import { AppError } from '../../utils/errors'
import { sessionClerkUserId } from '../../utils/admin-access'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  if (!sessionClerkUserId(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  try {
    const { user, inserted } = await syncLocalUser(event, { recordLoginAt: true })
    const query = getQuery(event)
    const returnTo = typeof query.returnTo === 'string' ? query.returnTo : undefined
    const to = resolveLoginDestination(returnTo, user.role === 'admin')

    if (!isAllowedLoginDestination(to)) {
      throw createError({ statusCode: 500, statusMessage: 'Internal Server Error' })
    }

    // Count only the insert winner for a newly created, backend-verified Clerk account.
    const created = user.clerkCreatedAt?.getTime()
    if (inserted && created && created <= Date.now() && Date.now() - created <= 10 * 60000) {
      const signup = { conversion_id: crypto.randomUUID(), conversion_time: new Date(created).toISOString() }
      recordConversion(event, 'sign_up', signup)
      return { to, signup }
    }
    return { to }
  }
  catch (error) {
    if (error instanceof AppError && error.code === 'UNAUTHORIZED') {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    }
    if (error instanceof AppError && error.code === 'SERVICE_UNAVAILABLE') {
      throw createError({ statusCode: 503, statusMessage: 'Service Unavailable' })
    }
    throw error
  }
})
