import { contactCandidate } from '../../../services/submission-email'
import { runDatabaseOperation } from '../../../database/client'
import { getSubmission } from '../../../services/submissions'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { requireAdmin } from '../../../utils/require-admin'

const SUBMISSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    await requireAdmin(event)
    const id = getRouterParam(event, 'id') ?? ''
    if (!SUBMISSION_ID.test(id)) throw new DirectoryError('NOT_FOUND')
    const data = await runDatabaseOperation(event, async (db) => {
      const detail = await getSubmission(db, id)
      const candidate = detail.status === 'pending' ? await contactCandidate(db, id) : null
      return candidate ? { ...detail, contactCandidate: candidate } : detail
    })
    return { success: true as const, data }
  }
  catch (error) {
    return handleDirectoryError(event, error)
  }
})
