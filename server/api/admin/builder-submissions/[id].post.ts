import { afterReview } from '../../../services/publication-email'
import { reviewBuilderSubmission } from '../../../services/builder-submissions'
import { REVIEW_BODY_MAX } from '../../../../shared/submissions'
import { runDatabaseOperation } from '../../../database/client'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../../utils/request-guards'
import { requireAdmin } from '../../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    const admin = await requireAdmin(event)
    const raw = await readLimitedJson(event, REVIEW_BODY_MAX)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new DirectoryError('INVALID_BODY')
    const body = raw as Record<string, unknown>
    const id = getRouterParam(event, 'id') ?? ''
    const data = await runDatabaseOperation(event, db => reviewBuilderSubmission(db, id, admin.id, body))
    await afterReview(event, { id })
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
