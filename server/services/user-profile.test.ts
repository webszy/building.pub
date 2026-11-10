import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLocalUserConflictUpdate, mapClerkUserToProfile } from './user-profile.ts'
test('Clerk profile sync preserves identity and never reintroduces business entitlements', () => {
  const profile = mapClerkUserToProfile({ id: 'clerk_test', firstName: ' Ada ', lastName: ' Lovelace ', username: null, imageUrl: null, fullName: null, emailAddresses: [{ emailAddress: 'ada@example.com', verification: { status: 'verified' } }], createdAt: 1700000000000, updatedAt: 1700000001000 })
  assert.equal(profile.displayName, 'Ada Lovelace')
  assert.equal(profile.emailVerified, true)
  const update = buildLocalUserConflictUpdate(profile, new Date())
  for (const key of ['id', 'clerkUserId', 'createdAt', 'clerkCreatedAt', 'credits', 'role']) assert.equal(key in update, false)
})
