import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { accountCleanup as signals, users } from '../database/schema'
import { disableLocalAccount } from './account-lifecycle'

const now = sql<number>`unixepoch()`

// Only a verified Clerk callback can enqueue a subject. Ban -> deletion is the
// sole upgrade. An old ban can never mark a concurrent deletion complete.
export async function receiveAccountEvent(db: Database, subject: string, deleted: boolean) {
  const record = db.insert(signals).values({ subject, deleted, received: now })
    .onConflictDoUpdate({
      target: signals.subject,
      set: { deleted, received: now, completed: null, attempts: 0, attempted: null },
      setWhere: and(eq(signals.deleted, false), sql`${Number(deleted)} = 1`),
    })
  // Serialize with the very first login too. If the user is already known,
  // the signal alone gates access until cleanup commits.
  await db.batch([
    record,
    db.insert(users).values({
      id: crypto.randomUUID(), clerkUserId: subject, createdAt: now, updatedAt: now, lastSeenAt: now, disabledAt: now,
    }).onConflictDoNothing({ target: users.clerkUserId }),
  ])
  await reconcile(db, subject)
}

async function reconcile(db: Database, subject: string) {
  const [event] = await db.update(signals).set({ attempted: now, attempts: sql`attempts + 1` })
    .where(and(eq(signals.subject, subject), isNull(signals.completed)))
    .returning({ deleted: signals.deleted, attempts: signals.attempts })
  if (!event) return
  try {
    await disableLocalAccount(db, { clerkUserId: subject }, event.deleted)
  } catch {
    console.error('[account-cleanup] pending', { attempts: event.attempts, repeated: event.attempts > 1 })
    throw new Error('Account cleanup pending')
  }
}

// Scheduled binding only. Never infer deletion from a provider lookup error.
export async function retryAccountCleanup(db: Database) {
  const due = await db.select({ subject: signals.subject }).from(signals)
    .where(isNull(signals.completed)).orderBy(asc(signals.attempted), asc(signals.received)).limit(4)
  let failed = 0
  for (const row of due) {
    try { await reconcile(db, row.subject) } catch { failed++ }
  }
  if (failed) console.error('[account-cleanup] scheduled retries failed', { failed })
}
