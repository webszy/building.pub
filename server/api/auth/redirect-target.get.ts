import { isAllowedLoginDestination, resolveLoginDestination } from '../../../shared/login-redirect'
import { ensureLocalUser } from '../../services/users'
import { AppError } from '../../utils/errors'
import { sessionClerkUserId } from '../../utils/admin-access'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  if (!sessionClerkUserId(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  try {
    const user = await ensureLocalUser(event, { recordLoginAt: true })
    const query = getQuery(event)
    const returnTo = typeof query.returnTo === 'string' ? query.returnTo : undefined
    const to = resolveLoginDestination(returnTo, user.role === 'admin')

    if (!isAllowedLoginDestination(to)) {
      throw createError({ statusCode: 500, statusMessage: 'Internal Server Error' })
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
