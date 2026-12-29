import { ignoreActivity } from '../../utils/analytics-request'
import { runDatabaseOperation } from '../../database/client'
import { recordImpressions } from '../../services/discover'
import { handleDirectoryError } from '../../utils/directory-error'
import { assertJsonWrite, readLimitedJson, submissionBucketKey } from '../../utils/request-guards'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    if (await ignoreActivity(event)) return { success: true }
    const body = await readLimitedJson(event, 2048)
    const bucket = await submissionBucketKey(event)
    await runDatabaseOperation(event, db => recordImpressions(db, body, bucket))
    return { success: true }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
