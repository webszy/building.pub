type ServerEvent = Parameters<typeof getRequestURL>[0]

export function sessionClerkUserId(event: ServerEvent): string | null {
  try {
    const authFn = event.context.auth
    if (typeof authFn !== 'function') return null

    const auth = authFn({ acceptsToken: 'session_token' })
    if (!auth?.isAuthenticated || typeof auth.userId !== 'string' || auth.userId.length === 0) {
      return null
    }

    return auth.userId
  } catch {
    return null
  }
}
