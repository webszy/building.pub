import { runDatabaseOperation } from '../../database/client'
import { decideClaim } from '../../services/claims'
import { DirectoryError, handleDirectoryError } from '../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../utils/request-guards'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    assertJsonWrite(event)
    if (!getRequestHeader(event, 'origin')) throw new DirectoryError('FORBIDDEN')
    const actor = await requireAdmin(event)
    const body = await readLimitedJson(event, 16384)
    const data = await runDatabaseOperation(event, db => decideClaim(db, actor.id, body))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
