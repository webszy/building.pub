import { and, eq, exists, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import {
  accountCleanup, agentJobs, agentTokens, billingCustomers, builderPrivacyReviews, builderSubmissions,
  claimRequests as claims, publicationChanges as changes, submissionNotifications, submissionRateLimits,
  submissions, users, webReceipts,
} from '../database/schema'

// A verified signal blocks authority even if a subsequent cleanup batch failed.
export const enabledUser = and(isNull(users.disabledAt),
  sql`not exists (select 1 from account_cleanup where subject=${users.clerkUserId})`)

// This expression belongs inside the mutation, after the HTTP session check.
export function activeAccount(db: Database, id: string, admin = false) {
  return exists(db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, id), enabledUser, admin ? eq(users.role, 'admin') : undefined)))
}

// During a failed or delayed cleanup do not publish a personal draft whose
// submitter already has a verified deletion. Institutional review is independent.
export function reviewableSubmission(table: typeof submissions | typeof builderSubmissions) {
  return or(eq(table.institutional, true), sql`not exists (
    select 1 from users u join account_cleanup c on c.subject=u.clerk_user_id
    where u.id=${table.submittedBy} and c.deleted=1)`)
}

// Called only for a verified provider event. Keep the external subject as a
// tombstone so delayed sessions and login sync cannot recreate a grant.
export async function disableLocalAccount(db: Database, subject: string | { clerkUserId: string }, deleted: boolean) {
  const now = sql<number>`unixepoch()`
  const clear = {
    agentDisabledAt: sql`coalesce(agent_disabled_at, unixepoch())`,
    disabledAt: sql`coalesce(disabled_at, unixepoch())`,
    ...(deleted && {
      primaryEmail: null, emailVerified: false, firstName: null, lastName: null, displayName: null, username: null,
      avatarUrl: null, clerkCreatedAt: null, clerkUpdatedAt: null, lastLoginAt: null, role: 'user' as const,
    }),
  }
  // A callback may beat the first login sync. Upsert under the unique external
  // subject and resolve the winning local ID inside this same D1 transaction.
  const userId = typeof subject === 'string' ? subject
    : sql<string>`(select id from users where clerk_user_id = ${subject.clerkUserId})`
  const account = typeof subject === 'string'
    ? db.update(users).set(clear).where(eq(users.id, subject))
    : db.insert(users).values({
        id: crypto.randomUUID(), clerkUserId: subject.clerkUserId,
        createdAt: now, updatedAt: now, lastSeenAt: now, disabledAt: now, agentDisabledAt: now,
      }).onConflictDoUpdate({ target: users.clerkUserId, set: clear })
  const cancel = db.update(changes).set({ status: 'rejected', reviewed: now, patch: null })
    .where(and(eq(changes.author, userId), isNotNull(changes.claimId), eq(changes.status, 'pending')))
  const revoke = db.update(claims).set({
    status: 'revoked', revoked: now, revision: sql`revision + 1`,
  }).where(and(eq(claims.userId, userId), inArray(claims.status, ['pending', 'needs_info', 'approved'])))
  const legacy = eq(agentJobs.owner, userId)
  const completed = typeof subject === 'string' ? [] : [
    db.update(accountCleanup).set({ completed: now })
      .where(and(eq(accountCleanup.subject, subject.clerkUserId), eq(accountCleanup.deleted, deleted), isNull(accountCleanup.completed))),
  ]
  const disable = [
    cancel, revoke,
    db.update(agentTokens).set({ revoked: now }).where(and(eq(agentTokens.owner, userId), isNull(agentTokens.revoked))),
    // A leased send without an acknowledgement needs reconciliation. Keep its
    // lease and reservations, never redispatch or claim a delivery outcome.
    db.update(agentJobs).set({ payload: '{}', error: 'HANDOFF_UNCERTAIN' })
      .where(and(legacy, eq(agentJobs.state, 'unsent'), isNotNull(agentJobs.sent))),
    db.update(agentJobs).set({ payload: '{}', entity: null, credit: null, state: 'failed', error: 'ACCOUNT_DISABLED' })
      .where(and(legacy, or(eq(agentJobs.state, 'queued'), and(eq(agentJobs.state, 'unsent'), isNull(agentJobs.sent))))),
    db.update(agentJobs).set({ payload: '{}', entity: null, credit: null })
      .where(and(legacy, eq(agentJobs.state, 'failed'))),
    db.update(agentJobs).set({ payload: '{}' }).where(and(legacy, eq(agentJobs.state, 'succeeded'))),
    // Never match notices by mailbox. The sending state belongs to the existing
    // handoff/uncertainty protocol, not the cancellation path.
    db.update(submissionNotifications).set({
      email: null, projectContactEmail: null, contactSourceUrl: null,
      state: sql`case when state in ('waiting','queued') then 'closed' else state end`,
    }).where(inArray(submissionNotifications.jobId, db.select({ id: agentJobs.id }).from(agentJobs).where(legacy))),
  ]
  if (!deleted) {
    await db.batch([account, ...disable, ...completed])
    return
  }

  const owned = db.select({ id: webReceipts.id }).from(webReceipts).where(eq(webReceipts.owner, userId))
  const personal = (table: typeof submissions | typeof builderSubmissions) => and(eq(table.institutional, false),
    or(inArray(table.id, owned), eq(table.submittedBy, userId),
      inArray(table.id, db.select({ id: agentJobs.id }).from(agentJobs).where(legacy)),
      inArray(table.id, db.select({ id: agentJobs.builderResultId }).from(agentJobs).where(legacy))))
  const removePrivate = {
    submittedBy: null, followUp: null, evidence: null,
    status: sql`case when status = 'pending' then 'rejected' else status end`,
  }
  // Review only profiles the subject supplied or edited. A grant alone says
  // nothing about authorship. Public relations and publication dates stay put.
  const review = db.insert(builderPrivacyReviews).select(sql`
    select lower(hex(randomblob(16))), id, unixepoch(), null, null from builders
    where id in (select builder_id from builder_submissions where ${personal(builderSubmissions)})
       or id in (select target from publication_changes where kind='builder' and operation='edit'
         and author=${userId} and claim_id is not null and status='approved' and patch is not null)
  `).onConflictDoNothing()
  await db.batch([
    account, ...disable, review,
    // Only the person who explicitly published the profile is its data subject.
    // This also covers a previous manager who already released their claim.
    db.update(claims).set({ profileConsentedAt: null })
      .where(and(eq(claims.userId, userId), isNotNull(claims.profileConsentedAt))),
    db.update(agentTokens).set({ name: 'Retired' }).where(eq(agentTokens.owner, userId)),
    db.update(billingCustomers).set({ emailSnapshot: null }).where(eq(billingCustomers.userId, userId)),
    db.update(changes).set({ patch: null }).where(and(eq(changes.author, userId), isNotNull(changes.claimId))),
    db.update(claims).set({ sourceUrl: null, evidence: null, feedback: null, note: null }).where(eq(claims.userId, userId)),
    db.update(submissions).set({
      ...removePrivate, name: null, description: null, tagline: null, logoUrl: null, previewImageUrl: null, sourceUrl: null,
      url: 'https://redacted.invalid/', normalizedUrl: 'https://redacted.invalid/',
    }).where(and(personal(submissions), ne(submissions.status, 'approved'))),
    db.update(builderSubmissions).set({
      slug: 'redacted', profile: sql`'{}'`, sourceUrl: '',
      ...removePrivate,
    }).where(and(personal(builderSubmissions), ne(builderSubmissions.status, 'approved'))),
    // Keep approved URL aliases and public records, not a second copy of
    // user-supplied text that may differ from the approved publication.
    db.update(submissions).set({
      ...removePrivate, name: null, tagline: null, description: null, logoUrl: null, previewImageUrl: null, sourceUrl: null,
    }).where(and(personal(submissions), eq(submissions.status, 'approved'))),
    db.update(builderSubmissions).set({
      ...removePrivate, profile: sql`'{}'`,
      sourceUrl: sql`case when exists (select 1 from builders b where b.id=builder_id
        and source_url in (b.website_url,b.github_url,b.linkedin_url,b.x_url)) then source_url else '' end`,
    }).where(and(personal(builderSubmissions), eq(builderSubmissions.status, 'approved'))),
    db.update(agentJobs).set({ entity: null, credit: null }).where(and(legacy, eq(agentJobs.state, 'succeeded'),
      or(inArray(agentJobs.id, db.select({ id: submissions.id }).from(submissions).where(eq(submissions.status, 'rejected'))),
        inArray(agentJobs.id, db.select({ id: builderSubmissions.id }).from(builderSubmissions).where(eq(builderSubmissions.status, 'rejected')))))),
    db.delete(submissionRateLimits).where(or(...['claim:', 'write:admin:', 'project:admin:'].map(prefix =>
      eq(submissionRateLimits.bucketKey, sql`${prefix} || ${userId}`)))),
    // Keep a structured reason and only corroborated public evidence. Free text,
    // links with arbitrary parameters and applicant-visible feedback may contain PII.
    db.update(webReceipts).set({
      detached: true, owner: null, contact: null, fingerprint: '', relationship: 'detached', feedback: null,
      batchId: sql`'detached:' || id`,
      reason: sql`case
        when lower(reason) like '%privacy%' then 'Privacy concern'
        when lower(reason) like '%incorrect%' then 'Incorrect information'
        when lower(reason) like '%copyright%' then 'Copyright concern'
        else 'Removal requested' end ||
        case when source_url is not null then ' · Evidence supplied, verify independently' else '' end`,
      sourceUrl: sql`case when (target_type='project' and exists
        (select 1 from projects p where p.id=target_id and p.website_url=web_receipts.source_url))
        or (target_type='builder' and exists
        (select 1 from builders b where b.id=target_id and b.website_url=web_receipts.source_url))
        then source_url end`,
    }).where(and(eq(webReceipts.owner, userId), eq(webReceipts.kind, 'removal'))),
    db.delete(webReceipts).where(eq(webReceipts.owner, userId)),
    ...completed,
  ])
}
