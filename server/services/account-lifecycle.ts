import { and, eq, exists, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { claimRequests as claims, publicationChanges as changes, users, submissionRateLimits, webReceipts, submissions, builderSubmissions } from '../database/schema'

// This expression belongs inside the mutation, after the HTTP session check.
export function activeAccount(db: Database, id: string, admin = false) {
  return exists(db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, id), isNull(users.disabledAt), admin ? eq(users.role, 'admin') : undefined)))
}

// Called only for a verified provider event. Keep the external subject as a
// tombstone so delayed sessions and login sync cannot recreate a grant.
export async function disableLocalAccount(db: Database, subject: string | { clerkUserId: string }, deleted: boolean) {
  const now = sql<number>`unixepoch()`
  const clear = {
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
        createdAt: now, updatedAt: now, lastSeenAt: now, disabledAt: now,
      }).onConflictDoUpdate({ target: users.clerkUserId, set: clear })
  const cancel = db.update(changes).set({ status: 'rejected', reviewed: now, patch: null })
    .where(and(eq(changes.author, userId), isNotNull(changes.claimId), eq(changes.status, 'pending')))
  const revoke = db.update(claims).set({
    status: 'revoked', revoked: now, revision: sql`revision + 1`,
  }).where(and(eq(claims.userId, userId), inArray(claims.status, ['pending', 'needs_info', 'approved'])))
  if (!deleted) {
    await db.batch([account, cancel, revoke])
    return
  }
  const owned = db.select({ id: webReceipts.id }).from(webReceipts).where(eq(webReceipts.owner, userId))
  const removePrivate = {
    submittedBy: null, followUp: null, evidence: null,
    status: sql`case when status = 'pending' then 'rejected' else status end`,
  }
  await db.batch([
    account, cancel, revoke,
    db.update(claims).set({ sourceUrl: null, evidence: null, feedback: null, note: null }).where(eq(claims.userId, userId)),
    db.update(submissions).set(removePrivate).where(inArray(submissions.id, owned)),
    db.update(builderSubmissions).set(removePrivate).where(inArray(builderSubmissions.id, owned)),
    db.delete(submissionRateLimits).where(eq(submissionRateLimits.bucketKey, sql`'claim:' || ${userId}`)),
    db.delete(webReceipts).where(eq(webReceipts.owner, userId)),
  ])
}
