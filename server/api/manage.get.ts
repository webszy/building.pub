import { runDatabaseOperation } from '../database/client'
import { myManagement } from '../services/claims'
import { DirectoryError, handleDirectoryError } from '../utils/directory-error'
import { webApplicant } from '../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const actor = await webApplicant(event)
    if (!actor) throw new DirectoryError('UNAUTHORIZED')
    const data = await runDatabaseOperation(event, db => myManagement(db, actor))
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
