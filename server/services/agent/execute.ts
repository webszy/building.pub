import { invalidFields, tools, type Tool, type Fields } from '../../../shared/agent-contract'
import { REVIEW_BODY_MAX } from '../../../shared/submissions'
import { getDatabase } from '../../database/client'
import { submissionBucketKey } from '../../utils/request-guards'
import { resolveTrustedAppOrigin } from '../../utils/zBilling/application/create-checkout'
import { consumeIpWindow } from '../submissions'
import { addSubmissionEmail } from '../submission-email'
import { IntakeError } from './access'
import { accept, limits, type IntakeQueue } from './intake'
import { catalog } from './catalog'

// Both HTTP transports use the native incoming request. A loopback fetch here
// would lose the original edge address and create a separate admission path.
export async function agentContext(event: Parameters<typeof getDatabase>[0]) {
  const db = getDatabase(event)
  const env = event.context.cloudflare?.env as Record<string, unknown>
  const quota = limits(env)
  const base = resolveTrustedAppOrigin(event)
  const bucket = await submissionBucketKey(event)
  await consumeIpWindow(db, 'v1:' + bucket, new Date(), quota.reads, 60)
  return { db, env, base, bucket, quota, queue: env.INTAKE_QUEUE as IntakeQueue | undefined }
}

export async function executeTool(context: Awaited<ReturnType<typeof agentContext>>, name: Tool, raw: Record<string, unknown>) {
  const { db, base, bucket, quota, queue } = context
  const errors = invalidFields(name, raw)
  if (errors.length) throw new IntakeError(400, 'INVALID_FIELDS', undefined, errors)
  if (name === 'subscribe_submission_email') {
    const { resultId, ...contact } = raw
    return addSubmissionEmail(db, String(resultId), contact, bucket, 'official', context.env)
  }
  const data = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as Fields
  if (tools[name].method === 'GET') {
    const result = await catalog(db, name, data, base)
    return name === 'get_submission_schema' ? { ...result, limits: quota, candidateBodyBytes: 4096, maxBodyBytes: REVIEW_BODY_MAX } : result
  }
  return accept(db, queue, bucket, name === 'submit_project' ? 'project' : 'builder', data, quota, base, context.env)
}
