import { runDatabaseOperation } from '../../database/client'
import { publicMatch, selectedWork } from '../../services/web-submissions'
import { handleDirectoryError } from '../../utils/directory-error'
import { webBody } from '../../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    const { input } = await webBody(event, 8192)
    const { projectUrl, projectId } = (input ?? {}) as Record<string, unknown>
    const data = await runDatabaseOperation(event, db => projectId === undefined
      ? publicMatch(db, projectUrl)
      : selectedWork(db, projectId))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
