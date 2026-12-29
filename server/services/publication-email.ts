import { and, eq, inArray, or, sql } from 'drizzle-orm'
import { isNotificationEmail } from '../../shared/submission-email'
import type { Database } from '../database/client'
import { getDatabase } from '../database/client'
import { builderSubmissions, submissions, submissionNotifications as notices } from '../database/schema'
import { digest, seconds } from './agent/access'
import type { Delivery } from './agent/intake'
import { consumeIpWindow } from './submissions'
import { officialContact } from './submission-email'
import { resolveSubmissionResult } from './submission-result'
import { DirectoryError } from '../utils/directory-error'

type Notice = typeof notices.$inferSelect
type Event = Parameters<typeof getDatabase>[0]
type Message = { from: string, to: string, subject: string, text: string }
type Bindings = {
  APP_URL?: string
  PUBLICATION_EMAIL_ENABLED?: string
  PUBLICATION_EMAIL_FROM?: string
  PUBLICATION_EMAIL?: { send(message: Message): Promise<{ messageId: string }> }
  INTAKE_QUEUE?: { send(message: { v: 3, id: string }): Promise<unknown> }
}

const clear = { email: null, projectContactEmail: null, contactSourceUrl: null }
const at = (id: string, state: Notice['state']) => and(eq(notices.id, id), eq(notices.state, state))

function finish(db: Database, id: string, expected: Notice['state'], state: 'sent' | 'closed' | 'disabled' | 'failed', error?: string) {
  return db.update(notices).set({ ...clear, state, error: error ?? null, updatedAt: seconds() }).where(at(id, expected))
}

type Approval = { actor: string, contact: unknown }

async function schedule(db: Database, env: Bindings, id: string, approval?: Approval) {
  // Only waiting rows can be reserved. A transient read failure may be retried
  // without repeating a queue handoff, even if the first write committed.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await enqueue(db, env, id, approval)
      return
    } catch {
      if (attempt === 2) await finish(db, id, 'waiting', 'failed', 'SCHEDULING_FAILED')
    }
  }
}

async function enqueue(db: Database, env: Bindings, id: string, approval?: Approval) {
  const row = await db.select().from(notices).where(at(id, 'waiting')).get()
  if (!row) return
  const result = await resolveSubmissionResult(db, id)
  if (result === 'waiting') return
  if (typeof result === 'string') return finish(db, id, 'waiting', 'closed')
  const confirmed = approval && row.projectContactEmail && officialContact.safeParse(approval.contact)
  const official = confirmed && confirmed.success ? confirmed.data : null
  if (!row.email && !official) return finish(db, id, 'waiting', 'closed')
  if (env.PUBLICATION_EMAIL_ENABLED !== 'true') return finish(db, id, 'waiting', 'disabled')

  // Reserve both the result and its actual public resource before queue I/O.
  // Another approval (including an alias) cannot notify the same listing again.
  const [reserved] = await db.update(notices).set({
    state: 'queued', target: result.target, updatedAt: seconds(),
    confirmedBy: official ? approval!.actor : null,
    projectContactEmail: row.email ? null : official?.email,
    contactSourceUrl: row.email ? null : official?.contactSourceUrl,
  }).where(and(at(id, 'waiting'),
    sql`not exists (select 1 from submission_notifications where target=${result.target})`)).returning({ id: notices.id })
  if (!reserved) return finish(db, id, 'waiting', 'closed')
  try {
    if (!env.INTAKE_QUEUE) throw new Error()
    await env.INTAKE_QUEUE.send({ v: 3, id })
  } catch {
    await finish(db, id, 'queued', 'failed', 'QUEUE_UNAVAILABLE')
  }
}

// Called only after a successful review or explicit credit verification. Reading
// a result, editing a listing and restoring publication never schedule mail.
export async function afterReview(event: Event, input: { id: string, approval?: Approval }
  | { builderId: string, projectId: string }) {
  try {
    const db = getDatabase(event)
    const env = event.context.cloudflare?.env as Bindings
    if ('id' in input) await schedule(db, env, input.id, input.approval)
    else {
      // Verification releases the project's credit reservation even when the
      // reviewer chose a different builder. Close those results as well.
      const affected = await db.select({ id: notices.id }).from(notices).where(and(eq(notices.state, 'waiting'), or(
        inArray(notices.id, db.select({ id: builderSubmissions.id }).from(builderSubmissions)
          .where(and(eq(builderSubmissions.status, 'approved'), or(
            eq(builderSubmissions.builderId, input.builderId), eq(builderSubmissions.projectId, input.projectId))))),
        inArray(notices.id, db.select({ id: submissions.id }).from(submissions).where(and(
          eq(submissions.projectId, input.projectId), eq(submissions.status, 'approved')))),
      )))
      for (const row of affected) await schedule(db, env, row.id)
    }
  } catch {
    // Never serialize D1 exceptions: query parameters can include addresses.
    console.error('[publication-email] Post-review scheduling failed')
  }
}

function compose(env: Bindings, row: Notice, result: { name: string, path: string }): Message | null {
  const to = row.email ?? (row.confirmedBy ? row.projectContactEmail : null)
  const from = env.PUBLICATION_EMAIL_FROM
  if (!isNotificationEmail(from) || !isNotificationEmail(to) || !env.APP_URL) return null
  const url = new URL(env.APP_URL)
  if (url.protocol !== 'https:' || url.origin !== env.APP_URL) return null
  const kind = result.path.startsWith('/builder/') ? 'builder profile' : 'project'
  // Only approved public data, no HTML, tracking or user-controlled headers.
  const name = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@]|https?:|www\./iu.test(result.name) ? 'The ' + kind : result.name
  const reason = row.email
    ? 'You requested a one-time notification for this submission.'
    : 'This one-time listing notice was sent to the public business contact verified for this project.'
  return {
    from, to,
    subject: row.email ? 'Your ' + kind + ' is now live on building.pub' : 'A project is now listed on building.pub',
    text: name + ' is now published on building.pub.\n\nView the ' + kind + ': ' + url.origin + result.path + '\n\n' + reason,
  }
}

export async function deliverPublicationEmail(db: Database, env: Bindings, message: Delivery) {
  const body = message.body as { id?: unknown, v?: unknown } | null
  if (body?.v !== 3 || typeof body.id !== 'string') return message.ack()
  const id = body.id
  try {
    const row = await db.select().from(notices).where(at(id, 'queued')).get()
    if (!row) return message.ack()
    const result = await resolveSubmissionResult(db, id)
    if (typeof result === 'string' || result.target !== row.target) {
      await finish(db, id, 'queued', 'closed')
    } else if (env.PUBLICATION_EMAIL_ENABLED !== 'true' || !env.PUBLICATION_EMAIL) {
      await finish(db, id, 'queued', 'disabled')
    } else {
      const mail = compose(env, row, result)
      if (!mail) {
        await finish(db, id, 'queued', 'failed', 'INVALID_CONFIGURATION')
        return message.ack()
      }
      // Only the winning consumer obtains permission to send. Remove contact
      // data before handoff. There is no automatic resend after this point.
      const [claim] = await db.update(notices).set({ ...clear, state: 'sending', updatedAt: seconds() })
        .where(at(id, 'queued')).returning({ id: notices.id })
      if (!claim) return message.ack()
      try {
        const now = new Date()
        await consumeIpWindow(db, 'mail:' + await digest(mail.to.toLowerCase()), now, 3, 86400)
        await consumeIpWindow(db, 'mail:global', now, 60, 3600)
        const sent = await env.PUBLICATION_EMAIL.send(mail)
        if (!sent?.messageId) throw new Error()
        await finish(db, id, 'sending', 'sent')
      } catch (error) {
        const code = error instanceof DirectoryError && error.code === 'RATE_LIMITED' ? 'SEND_LIMIT' : 'DELIVERY_UNCERTAIN'
        await finish(db, id, 'sending', 'failed', code)
      }
    }
  } catch {
    if (message.attempts < 3) return message.retry({ delaySeconds: 2 ** message.attempts })
    await finish(db, id, 'queued', 'failed', 'PREPARATION_FAILED')
  }
  message.ack()
}
