import type { BuilderDirectoryResponse, BuilderListResponse } from '../../../shared/builders'
import { runDatabaseOperation } from '../../database/client'
import { listBuilderDirectory, listPublishedBuilders } from '../../services/builders'
import { handleDirectoryError, sendDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event): Promise<BuilderListResponse | BuilderDirectoryResponse> => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    const query = getQuery(event)
    if (query.view !== undefined) {
      if (query.view !== 'directory') return sendDirectoryError(event, 'INVALID_QUERY')
      const data = await runDatabaseOperation(event, database => listBuilderDirectory(database, query))
      return { success: true as const, data }
    }
    const data = await runDatabaseOperation(event, listPublishedBuilders)
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
