import { runDatabaseOperation } from '../../database/client'
import { decideNotification } from '../../services/publication-email'
import { DirectoryError, handleDirectoryError } from '../../utils/directory-error'
import { webBody } from '../../utils/web-applicant'
import { resolveTrustedAppOrigin } from '../../utils/zBilling/application/create-checkout'

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'cache-control': 'private, no-store',
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
  })
  try {
    const origin = resolveTrustedAppOrigin(event)
    const request = event.context.cloudflare?.request
    if (!origin.startsWith('https://') || getRequestHeader(event, 'origin') !== origin
      || !request || new URL(request.url).origin !== origin) throw new DirectoryError('FORBIDDEN')
    const { input } = await webBody(event, 1024)
    await runDatabaseOperation(event, db => decideNotification(db, event.context.cloudflare?.env, input))
    return { success: true }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
