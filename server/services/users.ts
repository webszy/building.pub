import { clerkClient } from '@clerk/nuxt/server'
import { eq } from 'drizzle-orm'
import { runDatabaseOperation } from '../database/client'
import { accountCleanup, users } from '../database/schema'
import { enabledUser } from './account-lifecycle'
import { AppError } from '../utils/errors'
import {
  lastLoginAtInsertValue,
  mapClerkUserToProfile,
  mergeLocalUserConflictUpdate,
  type EnsureLocalUserOptions,
  type LocalUser,
} from './user-profile'

export type { EnsureLocalUserOptions, LocalUser, NormalizedClerkProfile } from './user-profile'
export {
  LOCAL_USER_CONFLICT_UPDATE_KEYS,
  LOCAL_USER_IMMUTABLE_KEYS,
  buildLocalUserConflictUpdate,
  clerkMsToDate,
  lastLoginAtInsertValue,
  mapClerkUserToProfile,
  mergeLocalUserConflictUpdate,
  normalizeBlankString,
  resolveDisplayName,
  selectPrimaryEmail,
} from './user-profile'

type ServerEvent = Parameters<typeof getRequestURL>[0]
type ClerkBackendClient = ReturnType<typeof clerkClient>

/**
 * `@clerk/nuxt` types `clerkClient` against a nested h3 copy under pnpm, while
 * Nitro/app code uses the project-level h3. The runtime event is the same object;
 * only the duplicate H3Event type identity differs.
 */
function getClerkBackendClient(event: ServerEvent): ClerkBackendClient {
  return (clerkClient as (event: ServerEvent) => ClerkBackendClient)(event)
}

function getSessionAuth(event: ServerEvent) {
  const authFn = event.context.auth

  if (typeof authFn !== 'function') {
    throw new AppError('UNAUTHORIZED')
  }

  // Local user identity must come from a Clerk session token.
  return authFn({ acceptsToken: 'session_token' })
}

export async function findLocalUserByClerkId(
  event: ServerEvent,
  clerkUserId: string,
): Promise<LocalUser | null> {
  const rows = await runDatabaseOperation(event, database =>
    database
      .select({ user: users, received: accountCleanup.received })
      .from(users)
      .leftJoin(accountCleanup, eq(accountCleanup.subject, users.clerkUserId))
      .where(eq(users.clerkUserId, clerkUserId))
      .limit(1),
  )

  const row = rows[0]
  if (row?.received != null && row.user.disabledAt == null) throw new AppError('UNAUTHORIZED')
  return row?.user ?? null
}

export async function ensureLocalUser(
  event: ServerEvent,
  options?: EnsureLocalUserOptions,
): Promise<LocalUser> {
  return (await syncLocalUser(event, options)).user
}

// Recheck upstream status for a privileged request without refreshing local
// profile data or treating a failed lookup as a deletion signal.
export async function verifyClerkUser(event: ServerEvent, subject: string) {
  // Avoid importing `@clerk/backend` directly (transitive under pnpm; vue-tsc cannot resolve it).
  // Let getUser's return type flow into mapClerkUserToProfile(ClerkUserLike).
  let clerkUser: Parameters<typeof mapClerkUserToProfile>[0]

  try {
    clerkUser = await getClerkBackendClient(event).users.getUser(subject)
  }
  catch {
    // Do not attach raw Clerk errors as cause — messages may include request details.
    console.error('[users] Clerk backend user fetch failed')
    throw new AppError('SERVICE_UNAVAILABLE')
  }

  if (('banned' in clerkUser && clerkUser.banned) || ('locked' in clerkUser && clerkUser.locked)) {
    throw new AppError('UNAUTHORIZED')
  }
  if (clerkUser.id !== subject) throw new AppError('INTERNAL_ERROR')
  return clerkUser
}

export async function syncLocalUser(event: ServerEvent, options?: EnsureLocalUserOptions) {
  const auth = getSessionAuth(event)

  if (!auth.isAuthenticated) {
    throw new AppError('UNAUTHORIZED')
  }

  if (!auth.userId) {
    // Authenticated state without a user id is unexpected; do not write D1.
    console.error('[users] Authenticated Clerk session missing userId')
    throw new AppError('INTERNAL_ERROR')
  }

  const clerkUser = await verifyClerkUser(event, auth.userId)
  const profile = mapClerkUserToProfile(clerkUser)
  if (profile.clerkUserId !== auth.userId) {
    console.error('[users] Clerk backend returned a mismatched user')
    throw new AppError('INTERNAL_ERROR')
  }
  const now = new Date()
  const conflictUpdate = mergeLocalUserConflictUpdate(profile, now, options)

  const candidateId = crypto.randomUUID()
  const [localUser] = await runDatabaseOperation(event, database =>
    database
      .insert(users)
      .values({
        id: candidateId,
        clerkUserId: profile.clerkUserId,
        primaryEmail: profile.primaryEmail,
        emailVerified: profile.emailVerified,
        firstName: profile.firstName,
        lastName: profile.lastName,
        displayName: profile.displayName,
        username: profile.username,
        avatarUrl: profile.avatarUrl,
        clerkCreatedAt: profile.clerkCreatedAt,
        clerkUpdatedAt: profile.clerkUpdatedAt,
        createdAt: now,
        updatedAt: now,
        lastSeenAt: now,
        lastLoginAt: lastLoginAtInsertValue(now, options),
        role: 'user',
      })
      .onConflictDoUpdate({
        target: users.clerkUserId,
        set: conflictUpdate,
        setWhere: enabledUser,
      })
      .returning(),
  )

  if (!localUser) {
    throw new AppError('UNAUTHORIZED')
  }

  return { user: localUser, inserted: localUser.id === candidateId }
}
