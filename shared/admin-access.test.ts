import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clerkIdInAllowlist } from './admin-access.ts'

test('admin allowlist matches only exact trimmed Clerk ids', () => {
  assert.equal(clerkIdInAllowlist('user_a', 'user_a, user_b'), true)
  assert.equal(clerkIdInAllowlist('user_b', ' user_a ,user_b '), true)
  assert.equal(clerkIdInAllowlist('user_c', 'user_a,user_b'), false)
  assert.equal(clerkIdInAllowlist('user_a', ''), false)
  assert.equal(clerkIdInAllowlist('user_a', 'user_a@example.com'), false)
  assert.equal(clerkIdInAllowlist('', 'user_a'), false)
})
