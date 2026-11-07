/** True when the Clerk user id is present in the server allowlist string. */
export function clerkIdInAllowlist(userId: string, rawAllowlist: unknown): boolean {
  if (userId.length === 0 || typeof rawAllowlist !== 'string') return false

  const allowed = new Set(
    rawAllowlist.split(',').map(id => id.trim()).filter(id => id.length > 0),
  )

  return allowed.has(userId)
}
