import { runDatabaseOperation } from '../../database/client'
import { adminOverview } from '../../services/admin-overview'
import { handleDirectoryError } from '../../utils/directory-error'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    await requireAdmin(event)
    const data = await runDatabaseOperation(event, db => adminOverview(db))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
