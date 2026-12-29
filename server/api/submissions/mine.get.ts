import { runDatabaseOperation } from '../../database/client'
import { myReceipts } from '../../services/web-progress'
import { handleDirectoryError } from '../../utils/directory-error'
import { webApplicant } from '../../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const owner = await webApplicant(event)
    return { success: true as const, data: await runDatabaseOperation(event, db => myReceipts(db, owner)) }
  } catch (error) { return handleDirectoryError(event, error) }
})
