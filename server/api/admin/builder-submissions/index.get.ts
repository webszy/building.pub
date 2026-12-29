import { parseSubmissionListQuery } from '../../../../shared/submissions'
import { runDatabaseOperation } from '../../../database/client'
import { listBuilderSubmissions } from '../../../services/builder-submissions'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { requireAdmin } from '../../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    await requireAdmin(event)
    const parsed = parseSubmissionListQuery(getQuery(event))
    if (!parsed.ok) throw new DirectoryError('INVALID_QUERY')
    const data = await runDatabaseOperation(event, database => listBuilderSubmissions(database, parsed.query))
    return { success: true as const, data }
  }
  catch (error) {
    return handleDirectoryError(event, error)
  }
})
