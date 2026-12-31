import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { isContactSourceUrl, isNotificationEmail } from '../../shared/submission-email'
import type { Database } from '../database/client'
import { agentJobs as jobs, noticeConfirmations as confirmations, submissionNotifications as notices } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { digest, seconds } from './agent/access'
import { consumeIpWindow } from './submissions'

const address = z.string().refine(isNotificationEmail)
const subscription = z.strictObject({ email: address, confirmed: z.literal(true) })
export const officialContact = z.strictObject({ email: address, contactSourceUrl: z.string().refine(isContactSourceUrl) })

// A waiting page can also mean "approved, awaiting attribution". Only an
// outstanding application (or its durable queue reservation) can take an address.
function eligible(id: string, official: boolean) {
  const project = and(eq(jobs.id, id), eq(jobs.operation, 'project'))
  const builder = or(and(eq(jobs.id, id), eq(jobs.operation, 'builder')), eq(jobs.builderResultId, id))
  return and(isNull(jobs.owner), isNull(jobs.tokenId),
    official ? and(project, sql`json_extract(${jobs.payload}, '$.projectId') is null`) : or(project, builder),
    sql`(${jobs.state} in ('unsent','queued') or (${jobs.state}='succeeded' and (
      (${project} and exists (select 1 from submissions where id=${id} and status='pending'))
      or (${builder} and exists (select 1 from builder_submissions where id=${id} and status='pending'))
    )))`)
}

export async function canSubscribe(db: Database, id: string) {
  return !!await db.select({ id: jobs.id }).from(jobs).where(eligible(id, false)).get()
}

type Message = { from: string, to: string, subject: string, text: string, html: string }
export type MailBindings = {
  APP_URL: string
  PUBLICATION_EMAIL_ENABLED: string
  PUBLICATION_EMAIL_FROM: string
  PUBLICATION_EMAIL: { send(message: Message): Promise<{ messageId: string }> }
  INTAKE_QUEUE: { send(message: { v: 3, id: string, confirmation?: string }): Promise<unknown> }
}

export function mailReady(env: unknown): env is MailBindings {
  const config = env as Partial<MailBindings> | undefined
  if (config?.PUBLICATION_EMAIL_ENABLED !== 'true' || !isNotificationEmail(config.PUBLICATION_EMAIL_FROM)
    || typeof config.PUBLICATION_EMAIL?.send !== 'function' || typeof config.INTAKE_QUEUE?.send !== 'function'
    || typeof config.APP_URL !== 'string') return false
  try {
    const site = new URL(config.APP_URL)
    return site.protocol === 'https:' && site.origin === config.APP_URL
  } catch { return false }
}

export const day = 86400
export const noticeLifetime = 30 * day

// One result may have two competing private requests and one independently
// reviewed public contact. Restrict both the number of slots and repeat sends.
export async function requestConfirmation(db: Database, env: MailBindings, id: string, email: string, official: boolean) {
  const addressHash = await digest(email.toLowerCase())
  const now = seconds()
  const confirmation = crypto.randomUUID()
  const inserted = await db.all(sql`insert into notice_confirmations (id,notice_id,address_hash,email,official,expires)
    select ${confirmation},id,${addressHash},${email},${Number(official)},${now + day}
    from submission_notifications where id=${id} and state='waiting' and verified_id is null
      and updated_at > ${now - noticeLifetime}
      and not exists (select 1 from submission_rate_limits where bucket_key=${'notice-declined:' + addressHash}
        and window_started_at>${now - noticeLifetime})
      and (select count(*) from notice_confirmations where notice_id=${id} and official=${Number(official)}
        and email is not null and expires>${now}) < ${official ? 1 : 2}
    on conflict(notice_id,address_hash) do nothing returning id`)
  if (!inserted.length) return
  try {
    await env.INTAKE_QUEUE.send({ v: 3, id, confirmation })
  } catch {
    // A lost acknowledgement may already have resulted in a delivery claim.
    await db.delete(confirmations).where(and(eq(confirmations.id, confirmation), isNull(confirmations.declineHash)))
    throw new DirectoryError('SERVICE_UNAVAILABLE')
  }
}

export async function addSubmissionEmail(db: Database, id: string, raw: unknown, bucket: string, kind: 'official' | 'active', env: unknown) {
  const official = kind === 'official'
  const parsed = (official ? officialContact : subscription).safeParse(raw)
  if (!z.uuidv4().safeParse(id).success || !parsed.success) throw new DirectoryError('INVALID_BODY')
  if (!mailReady(env)) throw new DirectoryError('SERVICE_UNAVAILABLE')
  const now = new Date()
  await consumeIpWindow(db, 'notice:' + bucket, now, 5, 60)
  const contact = parsed.data
  const source = 'contactSourceUrl' in contact ? contact.contactSourceUrl : null
  if (!await db.select({ id: jobs.id }).from(jobs).where(eligible(id, official)).get()) throw new DirectoryError('NOT_FOUND')
  await consumeIpWindow(db, 'notice:global', now, 120, 3600)
  // This row represents the result. Its email remains null until explicit
  // mailbox confirmation. A visitor can neither replace nor inspect it.
  await db.run(sql`insert into submission_notifications
    (id, job_id, project_contact_email, contact_source_url, updated_at)
    select ${id}, ${jobs.id}, ${official ? contact.email : null}, ${source}, ${seconds()}
    from ${jobs} where ${eligible(id, official)}
    on conflict(id) do update set
      project_contact_email=coalesce(project_contact_email,excluded.project_contact_email),
      contact_source_url=coalesce(contact_source_url,excluded.contact_source_url)
    where state='waiting' and verified_id is null`)
  if (!official) await requestConfirmation(db, env, id, contact.email, false)
  return { message: 'Request received.' }
}

// Only the authenticated, single-submission Admin detail may call this query.
export async function contactCandidate(db: Database, id: string) {
  const row = await db.select({ email: notices.projectContactEmail, contactSourceUrl: notices.contactSourceUrl })
    .from(notices).where(and(eq(notices.id, id), eq(notices.state, 'waiting'))).get()
  const parsed = officialContact.safeParse(row)
  return parsed.success ? parsed.data : null
}
