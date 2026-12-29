import { isProjectSlug } from '../../../shared/submissions'
import { runDatabaseOperation } from '../../database/client'
import { getPublishedBuilderBySlug } from '../../services/builders'
import { handleDirectoryError, sendDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  if (!slug || !isProjectSlug(slug)) return sendDirectoryError(event, 'NOT_FOUND')

  try {
    const builder = await runDatabaseOperation(event, database => getPublishedBuilderBySlug(database, slug))
    if (!builder) return sendDirectoryError(event, 'NOT_FOUND')
    return { success: true as const, data: builder }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
