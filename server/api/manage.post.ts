import { runDatabaseOperation } from '../database/client'
import { manage } from '../services/claims'
import { DirectoryError, handleDirectoryError } from '../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../utils/request-guards'
import { webApplicant } from '../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    assertJsonWrite(event)
    if (!getRequestHeader(event, 'origin')) throw new DirectoryError('FORBIDDEN')
    const actor = await webApplicant(event)
    if (!actor) throw new DirectoryError('UNAUTHORIZED')
    const body = await readLimitedJson(event, 16384)
    const data = await runDatabaseOperation(event, db => manage(db, actor, body))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
