import { publication } from '../../services/publication'
import { runDatabaseOperation } from '../../database/client'
import { handleDirectoryError } from '../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../utils/request-guards'
import { requireAdmin } from '../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    assertJsonWrite(event)
    const actor = await requireAdmin(event)
    const body = await readLimitedJson(event, 16384)
    const data = await runDatabaseOperation(event, db => publication(db, actor.id, body))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
