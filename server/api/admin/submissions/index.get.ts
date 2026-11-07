import { parseSubmissionListQuery } from '../../../../shared/submissions'
import { runDatabaseOperation } from '../../../database/client'
import { listSubmissions } from '../../../services/submissions'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { requireAdmin } from '../../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    await requireAdmin(event)
    const parsed = parseSubmissionListQuery(getQuery(event))
    if (!parsed.ok) throw new DirectoryError('INVALID_QUERY')
    const data = await runDatabaseOperation(event, database => listSubmissions(database, parsed.query))
    return { success: true as const, data }
  }
  catch (error) {
    return handleDirectoryError(event, error)
  }
})
