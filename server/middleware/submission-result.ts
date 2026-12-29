import { z } from 'zod'
import { runDatabaseOperation } from '../database/client'
import { canSubscribe } from '../services/submission-email'
import { resolveTrustedAppOrigin } from '../utils/zBilling/application/create-checkout'
import { getSubmissionResult } from '../services/submission-result'

export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event)
  if (!/^\/submission-result(?:\/|$)/i.test(pathname)) return
  setResponseHeader(event, 'cache-control', 'private, no-store')
  setResponseHeader(event, 'x-robots-tag', 'noindex, nofollow')
  setResponseHeader(event, 'referrer-policy', 'no-referrer')

  const id = z.uuidv4().safeParse(/^\/submission-result\/([^/]+)\/?$/.exec(pathname)?.[1])
  const result = id.success
    ? await runDatabaseOperation(event, db => getSubmissionResult(db, id.data)).catch(() => 'unavailable' as const)
    : 'missing'
  if (typeof result === 'object') return sendRedirect(event, result.path, 302)
  if (result === 'missing') setResponseStatus(event, 404)
  if (result === 'unavailable') setResponseStatus(event, 503)
  if (id.success && result === 'waiting') {
    try {
      event.context.submissionResultUrl = resolveTrustedAppOrigin(event) + '/submission-result/' + id.data
      event.context.canSubscribe = await runDatabaseOperation(event, db => canSubscribe(db, id.data))
    } catch {
      // An unavailable subscription option must not hide the review status.
      event.context.canSubscribe = false
    }
  }
  event.context.submissionResult = result
})
