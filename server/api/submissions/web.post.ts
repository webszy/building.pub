import { runDatabaseOperation } from '../../database/client'
import { recordConversion } from '../../services/ads'
import { submitWeb } from '../../services/web-submissions'
import { handleDirectoryError } from '../../utils/directory-error'
import { webApplicant, webBody } from '../../utils/web-applicant'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const { input, bucket } = await webBody(event, 24576)
    const owner = await webApplicant(event)
    const data = await runDatabaseOperation(event, db => submitWeb(db, owner, input, bucket))
    const project = data.receipts.find(item => item.kind === 'project')
    if (project && !data.replay) recordConversion(event, 'submit_product', { conversion_id: project.id, conversion_time: project.submittedAt })
    setResponseStatus(event, data.replay ? 200 : 201)
    return { success: true as const, data }
  } catch (error) { return handleDirectoryError(event, error) }
})
