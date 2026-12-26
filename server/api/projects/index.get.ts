import { parseProjectListQuery } from '../../../shared/projects'
import { runDatabaseOperation } from '../../database/client'
import { listPublishedProjects } from '../../services/projects'
import { handleApiEnvelopeError, sendApiEnvelopeError } from '../../utils/errors'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const parsed = parseProjectListQuery(getQuery(event))
  if (!parsed.ok) return sendApiEnvelopeError(event, 'INVALID_QUERY')

  try {
    const data = await runDatabaseOperation(event, database => listPublishedProjects(database, parsed.query))
    return { success: true as const, data }
  } catch (error) {
    return handleApiEnvelopeError(event, error)
  }
})
