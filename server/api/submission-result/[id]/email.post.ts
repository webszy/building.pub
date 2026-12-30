import { runDatabaseOperation } from '../../../database/client'
import { addSubmissionEmail } from '../../../services/submission-email'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { webBody } from '../../../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  setResponseHeader(event, 'x-robots-tag', 'noindex, nofollow')
  setResponseHeader(event, 'referrer-policy', 'no-referrer')
  try {
    const trusted = event.context.cloudflare?.request
    if (trusted && getRequestHeader(event, 'origin') !== new URL(trusted.url).origin) throw new DirectoryError('FORBIDDEN')
    const { input, bucket } = await webBody(event, 1024)
    const id = getRouterParam(event, 'id') ?? ''
    const data = await runDatabaseOperation(event, db => addSubmissionEmail(db, id, input, bucket, 'active', event.context.cloudflare?.env))
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
