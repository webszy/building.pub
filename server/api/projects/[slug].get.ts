import { isProjectSlug } from '../../../shared/submissions'
import { runDatabaseOperation } from '../../database/client'
import { getPublishedProjectBySlug } from '../../services/projects'
import { handleDirectoryError, sendDirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  if (!slug || !isProjectSlug(slug)) return sendDirectoryError(event, 'NOT_FOUND')

  try {
    const project = await runDatabaseOperation(event, database => getPublishedProjectBySlug(database, slug))
    if (!project) return sendDirectoryError(event, 'NOT_FOUND')
    return { success: true as const, data: project }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
