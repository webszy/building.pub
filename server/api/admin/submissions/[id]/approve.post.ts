import { afterReview } from '../../../../services/publication-email'
import { parseProjectDraft, REVIEW_BODY_MAX } from '../../../../../shared/submissions'
import { runDatabaseOperation } from '../../../../database/client'
import { approveSubmission } from '../../../../services/submissions'
import { DirectoryError, handleDirectoryError } from '../../../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../../../utils/request-guards'
import { requireAdmin } from '../../../../utils/require-admin'

const SUBMISSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    const body = await readLimitedJson(event, REVIEW_BODY_MAX)
    const admin = await requireAdmin(event)
    const id = getRouterParam(event, 'id') ?? ''
    if (!SUBMISSION_ID.test(id)) throw new DirectoryError('NOT_FOUND')
    const parsed = parseProjectDraft(body)
    const existingProjectId = (body as Record<string, unknown> | null)?.existingProjectId
    if (existingProjectId == null && !parsed.ok) throw new DirectoryError(parsed.code)

    const data = await runDatabaseOperation(event, database => approveSubmission(database, {
      submissionId: id,
      reviewerId: admin.id,
      revision: (body as Record<string, unknown> | null)?.revision,
      feedback: (body as Record<string, unknown> | null)?.feedback,
      reviewNote: (body as Record<string, unknown> | null)?.reviewNote,
      existingProjectId,
      draft: parsed.ok ? parsed.draft : undefined,
      now: new Date(),
    }))
    await afterReview(event, { id, approval: { actor: admin.id, contact: (body as Record<string, unknown>).confirmedContact } })
    return { success: true as const, data }
  }
  catch (error) {
    return handleDirectoryError(event, error)
  }
})
