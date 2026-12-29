import { runDatabaseOperation } from '../../database/client'
import { listPublishedBuilders } from '../../services/builders'
import { handleDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    const data = await runDatabaseOperation(event, listPublishedBuilders)
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
