import { runDatabaseOperation } from '../../database/client'
import { listClaims } from '../../services/claims'
import { handleDirectoryError } from '../../utils/directory-error'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    await requireAdmin(event)
    const data = await runDatabaseOperation(event, db => listClaims(db, getQuery(event)))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
