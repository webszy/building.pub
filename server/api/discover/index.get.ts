import { runDatabaseOperation } from '../../database/client'
import { discover } from '../../services/discover'
import { handleDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    const data = await runDatabaseOperation(event, db => discover(db, getQuery(event)))
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
