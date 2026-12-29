import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { claimRequests as claims, publicationChanges as changes, users, webReceipts, submissions, builderSubmissions } from '../database/schema'

// Called only for a verified provider event. Keep the external subject as a
// tombstone so delayed sessions and login sync cannot recreate a grant.
export async function disableLocalAccount(db: Database, userId: string, deleted: boolean) {
  const now = sql<number>`unixepoch()`
  const account = db.update(users).set({
    disabledAt: sql`coalesce(disabled_at, unixepoch())`,
    ...(deleted && {
      primaryEmail: null, emailVerified: false, firstName: null, lastName: null, displayName: null, username: null,
      avatarUrl: null, clerkCreatedAt: null, clerkUpdatedAt: null, lastLoginAt: null, role: 'user' as const,
    }),
  }).where(eq(users.id, userId))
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
    db.delete(webReceipts).where(eq(webReceipts.owner, userId)),
  ])
}
