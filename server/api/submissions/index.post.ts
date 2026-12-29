import { parseSubmissionBody, SUBMISSION_BODY_MAX } from '../../../shared/submissions'
import { runDatabaseOperation } from '../../database/client'
import { recordConversion } from '../../services/ads'
import { createSubmission } from '../../services/submissions'
import { DirectoryError, handleDirectoryError } from '../../utils/directory-error'
import {
  assertJsonWrite,
  readLimitedJson,
  submissionBucketKey,
} from '../../utils/request-guards'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    const body = await readLimitedJson(event, SUBMISSION_BODY_MAX)
    const parsed = parseSubmissionBody(body)
    if (!parsed.ok) throw new DirectoryError(parsed.code)
    const bucketKey = await submissionBucketKey(event)
    const now = new Date()

    const data = await runDatabaseOperation(event, database => createSubmission(database, {
      projectUrl: parsed.projectUrl,
      project: parsed.project,
      author: (body as Record<string, unknown>).author,
      bucketKey,
      now,
    }))

    recordConversion(event, 'submit_product', { conversion_id: data.id, conversion_time: data.submittedAt })
    setResponseStatus(event, 201)
    return { success: true as const, data }
  }
  catch (error) {
    return handleDirectoryError(event, error)
  }
})
