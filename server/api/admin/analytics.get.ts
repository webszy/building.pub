import { activitySummary } from '../../services/analytics'
import { runDatabaseOperation } from '../../database/client'
import { DirectoryError, handleDirectoryError } from '../../utils/directory-error'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    await requireAdmin(event)
    const days = getQuery(event).days ?? '7'
    if (days !== '7' && days !== '30') throw new DirectoryError('INVALID_QUERY')
    const data = await runDatabaseOperation(event, db => activitySummary(db, days === '7' ? 7 : 30))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
