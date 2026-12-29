import { parseSubmissionBody, REVIEW_BODY_MAX } from '../../../../shared/submissions'
import { createSubmission } from '../../../services/submissions'
import { runDatabaseOperation } from '../../../database/client'
import { DirectoryError, handleDirectoryError } from '../../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../../utils/request-guards'
import { requireAdmin } from '../../../utils/require-admin'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    const admin = await requireAdmin(event)
    const raw = await readLimitedJson(event, REVIEW_BODY_MAX)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new DirectoryError('INVALID_BODY')
    const body = raw as Record<string, unknown>
    const parsed = parseSubmissionBody(body)
    if (!parsed.ok) throw new DirectoryError(parsed.code)
    const data = await runDatabaseOperation(event, db => createSubmission(db, {
      ...parsed, author: body.author, bucketKey: `admin:${admin.id}`, submittedBy: admin.id, now: new Date(),
    }))
    return { success: true as const, data }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
