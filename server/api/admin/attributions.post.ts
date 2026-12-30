import { afterReview } from '../../services/publication-email'
import { REVIEW_BODY_MAX } from '../../../shared/submissions'
import { unlinkProjectBuilder, verifyProjectBuilder } from '../../services/builder-admin'
import { DirectoryError, handleDirectoryError } from '../../utils/directory-error'
import { assertJsonWrite, readLimitedJson } from '../../utils/request-guards'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  try {
    assertJsonWrite(event)
    const body = await readLimitedJson(event, REVIEW_BODY_MAX)
    if (!body || typeof body !== 'object') throw new DirectoryError('INVALID_BODY')
    const { action, projectId, builderId, evidence, publicSource } = body as Record<string, unknown>
    if (typeof projectId !== 'string' || typeof builderId !== 'string') throw new DirectoryError('INVALID_BODY')
    if (action === 'verify') await verifyProjectBuilder(event, projectId, builderId, { evidence, publicSource, publish: true })
    else if (action === 'unlink') await unlinkProjectBuilder(event, projectId, builderId)
    else throw new DirectoryError('INVALID_BODY')
    if (action === 'verify') await afterReview(event, { builderId, projectId })
    return { success: true as const }
  } catch (error) {
    return handleDirectoryError(event, error)
  }
})
