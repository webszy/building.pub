import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { isNotificationEmail } from '../../shared/submission-email'
import type { Database } from '../database/client'
import { getDatabase } from '../database/client'
import { builderSubmissions, submissions, submissionNotifications as notices, noticeConfirmations as confirmations } from '../database/schema'
import { digest, seconds } from './agent/access'
import type { Delivery } from './agent/intake'
import { consumeIpWindow } from './submissions'
import { confirmationHtml, publicationHtml } from './publication-email-template'
import { day, mailReady, noticeLifetime, officialContact, requestConfirmation, type MailBindings } from './submission-email'
import { resolveSubmissionResult } from './submission-result'
import { DirectoryError } from '../utils/directory-error'

type Notice = typeof notices.$inferSelect
type Confirmation = typeof confirmations.$inferSelect
type Event = Parameters<typeof getDatabase>[0]
type Approval = { actor: string, contact: unknown }

const clear = { email: null, projectContactEmail: null, contactSourceUrl: null }
const at = (id: string, state: Notice['state']) => and(eq(notices.id, id), eq(notices.state, state))

function finish(db: Database, id: string, expected: Notice['state'], state: 'sent' | 'closed' | 'disabled' | 'failed', error?: string) {
  return db.update(notices).set({ ...clear, state, error: error ?? null, updatedAt: seconds() }).where(at(id, expected))
}

async function schedule(db: Database, env: unknown, id: string, approval?: Approval) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await enqueue(db, env, id, approval)
      return
    } catch {
      if (attempt === 2) await finish(db, id, 'waiting', 'failed', 'SCHEDULING_FAILED')
    }
  }
}

// Both orders (review first or recipient first) pass through this reservation.
async function enqueue(db: Database, env: unknown, id: string, approval?: Approval) {
  const row = await db.select().from(notices).where(at(id, 'waiting')).get()
  if (!row) return
  const result = await resolveSubmissionResult(db, id)
  if (result === 'waiting') return
  if (typeof result === 'string' || row.updatedAt <= seconds() - noticeLifetime) return finish(db, id, 'waiting', 'closed')
  if (!mailReady(env)) return finish(db, id, 'waiting', 'disabled')

  if (!row.verifiedId) {
    // Reserve the public target while waiting for a late recipient. This
    // identifies aliases and lets withdrawal close outstanding invitations.
    const [target] = await db.update(notices).set({ target: result.target }).where(and(at(id, 'waiting'),
      sql`not exists (select 1 from submission_notifications where target=${result.target} and id<>${id})`))
      .returning({ id: notices.id })
    if (!target) return finish(db, id, 'waiting', 'closed')
    const official = row.projectContactEmail && approval && officialContact.safeParse(approval.contact)
    if (approval && official && official.success) {
      // Only an approved, reviewed candidate can receive this invitation.
      // The reviewer may correct the contact but cannot grant consent for it.
      const [reserved] = await db.update(notices).set({ confirmedBy: approval.actor, ...clear })
        .where(and(at(id, 'waiting'), isNull(notices.verifiedId), isNull(notices.confirmedBy),
          eq(notices.projectContactEmail, row.projectContactEmail!),
          sql`exists (select 1 from submissions where id=${id} and status='approved' and reviewed_by=${approval.actor})`))
        .returning({ id: notices.id })
      if (!reserved) return
      try {
        await requestConfirmation(db, env, id, official.data.email, true)
      } catch {
        await finish(db, id, 'waiting', 'failed', 'QUEUE_UNAVAILABLE')
      }
    } else {
      // Legacy email values, unchecked candidates and credentials that expired
      // cannot authorize a message. Keep live requests available for a late POST.
      await db.update(notices).set({ ...clear, state: sql`case when exists
        (select 1 from notice_confirmations where notice_id=${id} and email is not null and expires>unixepoch())
        then 'waiting' else 'closed' end` }).where(and(at(id, 'waiting'), isNull(notices.verifiedId)))
    }
    return
  }
  const [reserved] = await db.update(notices).set({
    state: 'queued', target: result.target, updatedAt: seconds(), error: null,
    projectContactEmail: null, contactSourceUrl: null,
  }).where(and(at(id, 'waiting'), eq(notices.verifiedId, row.verifiedId),
    sql`not exists (select 1 from submission_notifications where target=${result.target} and id<>${id})`)).returning({ id: notices.id })
  if (!reserved) return finish(db, id, 'waiting', 'closed')
  try {
    await env.INTAKE_QUEUE.send({ v: 3, id })
  } catch {
    await finish(db, id, 'queued', 'failed', 'QUEUE_UNAVAILABLE')
  }
}

export async function afterReview(event: Event, input: { id: string, approval?: Approval }
  | { builderId: string, projectId: string }) {
  try {
    const db = getDatabase(event)
    const env = event.context.cloudflare?.env
    if ('id' in input) await schedule(db, env, input.id, input.approval)
    else {
      const affected = await db.select({ id: notices.id }).from(notices).where(and(eq(notices.state, 'waiting'), or(
        inArray(notices.id, db.select({ id: builderSubmissions.id }).from(builderSubmissions)
          .where(and(eq(builderSubmissions.status, 'approved'), or(
            eq(builderSubmissions.builderId, input.builderId), eq(builderSubmissions.projectId, input.projectId),
            inArray(builderSubmissions.projectSubmissionId, db.select({ id: submissions.id }).from(submissions)
              .where(eq(submissions.projectId, input.projectId))))))),
        inArray(notices.id, db.select({ id: submissions.id }).from(submissions).where(and(
          eq(submissions.projectId, input.projectId), eq(submissions.status, 'approved')))),
      )))
      for (const row of affected) await schedule(db, env, row.id)
    }
  } catch {
    // D1 exceptions can contain query parameters, including addresses.
    console.error('[publication-email] Post-review scheduling failed')
  }
}

const consentInput = z.strictObject({
  id: z.uuidv4(), token: z.string().regex(/^[a-f0-9]{64}$/), action: z.enum(['confirm', 'decline']),
})
const secret = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '')
const credential = (row: Confirmation, action: string, token: string) =>
  digest([row.noticeId, row.id, row.addressHash, action, token].join(':'))

export async function decideNotification(db: Database, env: unknown, input: unknown) {
  const parsed = consentInput.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const { id, action, token } = parsed.data
  const row = await db.select().from(confirmations).where(eq(confirmations.id, id)).get()
  const missing = () => new DirectoryError('NOT_FOUND')
  if (!row || row.expires <= seconds()) throw missing()
  const hash = await credential(row, action, token)
  if (action === 'decline') {
    // A refusal retains only the address digest on this notice for a limited
    // period. If this was the winning address, the trigger cancels queued mail.
    const [removed] = await db.update(confirmations)
      .set({ email: null, confirmHash: null, declineHash: null, expires: seconds() + noticeLifetime })
      .where(and(eq(confirmations.id, id), eq(confirmations.declineHash, hash), sql`expires>unixepoch()`))
      .returning({ id: confirmations.id })
    if (!removed) throw missing()
    return
  }
  if (!mailReady(env)) throw new DirectoryError('SERVICE_UNAVAILABLE')
  if (!row.email || row.confirmHash !== hash || await digest(row.email.toLowerCase()) !== row.addressHash) throw missing()
  const [verified] = await db.update(notices).set({
    email: row.email, verifiedId: id, confirmedBy: row.official ? undefined : null, error: null,
  }).where(and(at(row.noticeId, 'waiting'), isNull(notices.verifiedId),
    sql`updated_at>unixepoch()-${noticeLifetime} and exists (select 1 from notice_confirmations
      where id=${id} and notice_id=${row.noticeId} and confirm_hash=${hash} and email=${row.email} and expires>unixepoch())`))
    .returning({ id: notices.id })
  if (!verified) throw missing()
  await schedule(db, env, verified.id)
}

async function sendConfirmation(db: Database, env: MailBindings, id: string, confirmation: string) {
  const row = await db.select().from(confirmations).where(and(eq(confirmations.id, confirmation),
    eq(confirmations.noticeId, id), isNull(confirmations.confirmHash))).get()
  if (!row || !isNotificationEmail(row.email) || row.expires <= seconds()) return
  const result = await resolveSubmissionResult(db, id)
  if (result === 'closed' || result === 'missing') return finish(db, id, 'waiting', 'closed')

  const confirm = secret()
  const decline = secret()
  const [claimed] = await db.update(confirmations).set({
    confirmHash: await credential(row, 'confirm', confirm), declineHash: await credential(row, 'decline', decline),
  }).where(and(eq(confirmations.id, confirmation), isNull(confirmations.confirmHash), eq(confirmations.email, row.email),
    sql`expires>unixepoch() and exists (select 1 from submission_notifications where id=${id}
      and state='waiting' and verified_id is null and updated_at>unixepoch()-${noticeLifetime}
      and (${Number(row.official)}=0 or confirmed_by is not null))`)).returning({ id: confirmations.id })
  if (!claimed) return

  try {
    const now = new Date()
    await consumeIpWindow(db, 'mail:confirmation:' + row.addressHash, now, 3, day)
    await consumeIpWindow(db, 'mail:result:' + id, now, 3, day)
    await consumeIpWindow(db, 'mail:confirmations', now, 60, 3600)
    const url = env.APP_URL + '/api/submission-result/consent'
    // Only the recipient receives these fragments. They are never sent on
    // GET, placed in an access log, returned by a public API or stored raw.
    const links = {
      confirm: url + '#' + confirmation + '.' + confirm,
      decline: url + '?action=decline#' + confirmation + '.' + decline,
      status: env.APP_URL + '/submission-result/' + id,
    }
    const accepted = await env.PUBLICATION_EMAIL.send({
      from: env.PUBLICATION_EMAIL_FROM, to: row.email, subject: 'Confirm a one-time building.pub notice',
      html: confirmationHtml(links),
      text: [
        'A one-time publication notice was requested for this address. No notice will be sent unless you confirm.',
        'Review and confirm within 24 hours: ' + links.confirm,
        'Decline or withdraw permission before delivery: ' + links.decline,
        'Review status: ' + links.status,
        'If you did not request this, you can ignore this message. Confirmation does not grant ownership.',
      ].join('\n\n'),
    })
    if (!accepted?.messageId) throw new Error()
  } catch (error) {
    const limited = error instanceof DirectoryError && error.code === 'RATE_LIMITED'
    if (limited) await db.delete(confirmations).where(eq(confirmations.id, confirmation))
    // Do not repeat an uncertain handoff. A message that did arrive remains
    // usable until its short expiry, never an automatic opt-in.
    await db.update(notices).set({ error: limited ? 'CONFIRMATION_LIMIT' : 'CONFIRMATION_UNCERTAIN' })
      .where(and(at(id, 'waiting'), isNull(notices.verifiedId)))
  }
}

function compose(env: MailBindings, row: Notice, result: { name: string, path: string }) {
  if (!isNotificationEmail(row.email)) return null
  const kind = result.path.startsWith('/builder/') ? 'builder profile' : 'project'
  const name = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@]|https?:|www\./iu.test(result.name) ? 'The ' + kind : result.name
  const reason = row.confirmedBy
    ? 'You confirmed this one-time listing notice at the public business contact verified for this project.'
    : 'You requested a one-time notification for this submission.'
  const url = env.APP_URL + result.path
  return {
    from: env.PUBLICATION_EMAIL_FROM, to: row.email,
    subject: row.confirmedBy ? 'A project is now listed on building.pub' : 'Your ' + kind + ' is now live on building.pub',
    html: publicationHtml({ kind, name, url, reason }),
    text: name + ' is now published on building.pub.\n\nView the ' + kind + ': ' + url + '\n\n' + reason,
  }
}

export async function deliverPublicationEmail(db: Database, env: unknown, message: Delivery) {
  const body = message.body as { id?: unknown, v?: unknown, confirmation?: unknown } | null
  if (body?.v !== 3 || typeof body.id !== 'string') return message.ack()
  const id = body.id
  const challenge = typeof body.confirmation === 'string'
  const expected = challenge ? 'waiting' : 'queued'
  try {
    const row = await db.select().from(notices).where(at(id, expected)).get()
    if (!row) return message.ack()
    if (!mailReady(env)) {
      await finish(db, id, expected, 'disabled')
    } else if (typeof body.confirmation === 'string') {
      await sendConfirmation(db, env, id, body.confirmation)
    } else {
      const result = await resolveSubmissionResult(db, id)
      if (!row.verifiedId || typeof result === 'string' || result.target !== row.target) {
        await finish(db, id, 'queued', 'closed')
        return message.ack()
      }
      const mail = compose(env, row, result)
      if (!mail) {
        await finish(db, id, 'queued', 'failed', 'INVALID_CONFIGURATION')
        return message.ack()
      }
      // Check the independent revocation credential in the final write.
      // Clearing its row and private fields is atomic with this handoff.
      const [claim] = await db.update(notices).set({ ...clear, state: 'sending', updatedAt: seconds() })
        .where(and(at(id, 'queued'), eq(notices.verifiedId, row.verifiedId),
          sql`exists (select 1 from notice_confirmations where id=${row.verifiedId} and notice_id=${id}
            and expires>unixepoch() and decline_hash is not null)`)).returning({ id: notices.id })
      if (!claim) {
        await finish(db, id, 'queued', 'closed')
        return message.ack()
      }
      try {
        const now = new Date()
        await consumeIpWindow(db, 'mail:' + await digest(mail.to.toLowerCase()), now, 3, day)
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
    await finish(db, id, expected, 'failed', 'PREPARATION_FAILED')
  }
  message.ack()
}

// Bounded work, called from the same scheduled maintenance as intake recovery.
export async function maintainNotifications(db: Database, _env: unknown) {
  const now = seconds()
  const cutoff = now - noticeLifetime
  await db.run(sql`delete from submission_rate_limits where bucket_key in (select bucket_key from submission_rate_limits
    where bucket_key like 'notice-declined:%' and window_started_at<=${cutoff} limit 64)`)
  await db.run(sql`update agent_jobs set credit=null, entity=case when entity like 'credit:%' then null else entity end
    where id in (select j.id from agent_jobs j where j.state='succeeded' and (j.credit like 'work:%' or j.credit like 'request:%')
      and j.owner is null and j.token_id is null and (
        exists(select 1 from submissions s where s.id=j.id and s.status='approved' and s.reviewed_at<=${cutoff})
        or exists(select 1 from builder_submissions b where b.id=j.id and b.status='approved' and b.reviewed_at<=${cutoff})
      ) limit 64)`)
  await db.run(sql`update submission_notifications set state='closed', email=null, project_contact_email=null,
    contact_source_url=null, updated_at=${now} where id in
    (select id from submission_notifications where state in ('waiting','queued') and
      (updated_at<=${cutoff} or verified_id in (select id from notice_confirmations where expires<=${now})) limit 64)`)
  await db.run(sql`delete from notice_confirmations where id in
    (select id from notice_confirmations where expires<=${now} order by expires limit 64)`)
  await db.run(sql`update submission_notifications set state='failed', error='DELIVERY_UNCERTAIN', updated_at=${now}
    where id in (select id from submission_notifications where state='sending' and updated_at<=${now - day} limit 64)`)
}
