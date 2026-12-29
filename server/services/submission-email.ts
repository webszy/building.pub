import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { isContactSourceUrl, isNotificationEmail } from '../../shared/submission-email'
import type { Database } from '../database/client'
import { agentJobs as jobs, submissionNotifications as notices } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { seconds } from './agent/access'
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

export async function addSubmissionEmail(db: Database, id: string, raw: unknown, bucket: string, kind: 'official' | 'active') {
  const official = kind === 'official'
  const parsed = (official ? officialContact : subscription).safeParse(raw)
  if (!z.uuidv4().safeParse(id).success || !parsed.success) throw new DirectoryError('INVALID_BODY')
  const now = new Date()
  await consumeIpWindow(db, 'notice:' + bucket, now, 5, 60)
  const contact = parsed.data
  const source = 'contactSourceUrl' in contact ? contact.contactSourceUrl : null
  if (!await db.select({ id: jobs.id }).from(jobs).where(eligible(id, official)).get()) throw new DirectoryError('NOT_FOUND')
  await consumeIpWindow(db, 'notice:global', now, 120, 3600)
  // Recheck eligibility at write time. Never disclose whether an earlier address won.
  const rows = await db.all(sql`insert into submission_notifications
    (id, job_id, email, project_contact_email, contact_source_url, updated_at)
    select ${id}, ${jobs.id}, ${official ? null : contact.email}, ${official ? contact.email : null}, ${source}, ${seconds()}
    from ${jobs} where ${eligible(id, official)}
    on conflict(id) do update set
      email=coalesce(email,excluded.email),
      project_contact_email=coalesce(project_contact_email,excluded.project_contact_email),
      contact_source_url=coalesce(contact_source_url,excluded.contact_source_url)
    where state='waiting' returning id`)
  if (!rows.length) throw new DirectoryError('NOT_FOUND')
  return { message: 'Request received.' }
}

// Only the authenticated, single-submission Admin detail may call this query.
export async function contactCandidate(db: Database, id: string) {
  const row = await db.select({ email: notices.projectContactEmail, contactSourceUrl: notices.contactSourceUrl })
    .from(notices).where(and(eq(notices.id, id), eq(notices.state, 'waiting'))).get()
  const parsed = officialContact.safeParse(row)
  return parsed.success ? parsed.data : null
}
