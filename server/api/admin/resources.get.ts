import { reviewContext } from '../../services/web-progress'
import { runDatabaseOperation } from '../../database/client'
import { reviewResources } from '../../services/builder-submissions'
import { handleDirectoryError } from '../../utils/directory-error'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    await requireAdmin(event)
    return { success: true as const, data: await runDatabaseOperation(event, async db => ({
      ...await reviewResources(db), ...await reviewContext(db),
    })) }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
