import { runDatabaseOperation } from '../../database/client'
import { followReceipt } from '../../services/web-progress'
import { handleDirectoryError } from '../../utils/directory-error'
import { webApplicant, webBody } from '../../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const { input } = await webBody(event, 16384)
    const owner = await webApplicant(event)
    return { success: true as const, data: await runDatabaseOperation(event, db => followReceipt(db, owner, input)) }
  } catch (error) { return handleDirectoryError(event, error) }
})
