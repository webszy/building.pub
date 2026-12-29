import { sessionClerkUserId } from './admin-access'
import { ensureLocalUser, findLocalUserByClerkId } from '../services/users'
import { DirectoryError } from './directory-error'
import { assertJsonWrite, readLimitedJson, submissionBucketKey } from './request-guards'
import { runDatabaseOperation } from '../database/client'
import { consumeIpWindow } from '../services/submissions'

type ServerEvent = Parameters<typeof getRequestURL>[0]
export async function webApplicant(event: ServerEvent) {
  const clerk = sessionClerkUserId(event)
  if (!clerk) return null
  const user = await findLocalUserByClerkId(event, clerk) ?? await ensureLocalUser(event)
  if (user.disabledAt != null) throw new DirectoryError('FORBIDDEN')
  return user.id
}

export async function webBody(event: ServerEvent, max: number) {
  assertJsonWrite(event)
  if (!getRequestHeader(event, 'origin')) throw new DirectoryError('FORBIDDEN')
  const bucket = await submissionBucketKey(event)
  await runDatabaseOperation(event, db => consumeIpWindow(db, 'web:' + bucket, new Date(), 60, 60))
  return { input: await readLimitedJson(event, max), bucket }
}
