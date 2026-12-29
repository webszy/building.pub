import { runDatabaseOperation } from '../../database/client'
import { reviewFollowUp } from '../../services/web-progress'
import { handleDirectoryError } from '../../utils/directory-error'
import { requireAdmin } from '../../utils/require-admin'
import { assertJsonWrite, readLimitedJson } from '../../utils/request-guards'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    assertJsonWrite(event)
    const admin = await requireAdmin(event)
    const input = await readLimitedJson(event, 8192)
    await runDatabaseOperation(event, db => reviewFollowUp(db, admin.id, input))
    return { success: true as const }
  } catch (error) { return handleDirectoryError(event, error) }
})
