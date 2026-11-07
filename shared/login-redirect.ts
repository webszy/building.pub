export const ADMIN_PROJECTS_PATH = '/admin/projects'

const INTERNAL_PATH = /^\/(?:[A-Za-z0-9][A-Za-z0-9_-]*)(?:\/[A-Za-z0-9][A-Za-z0-9_-]*)*$/

/**
 * Post-login destination.
 * A safe in-app return path wins. Admin-only paths require the server-verified flag.
 * Missing or rejected values use `/admin/projects` for an admin and `/` otherwise.
 */
export function resolveLoginDestination(raw: unknown, isAdmin: boolean): string {
  const fallback = isAdmin ? ADMIN_PROJECTS_PATH : '/'

  if (raw === '/') return '/'

  if (typeof raw !== 'string') return fallback
  if (raw.length === 0 || raw.length > 512 || raw !== raw.trim()) return fallback
  if (
    raw.includes('\\')
    || raw.includes('://')
    || raw.includes('?')
    || raw.includes('#')
    || raw.includes('%')
    || raw.includes('..')
    || !raw.startsWith('/')
    || raw.startsWith('//')
    || !INTERNAL_PATH.test(raw)
  ) {
    return fallback
  }

  if (raw === '/login' || raw.startsWith('/login/')) return fallback

  if (raw === '/admin' || raw.startsWith('/admin/')) {
    return isAdmin ? raw : '/'
  }

  return raw
}

/** True when `to` is a path this resolver can emit. Blocks external redirects. */
export function isAllowedLoginDestination(to: unknown): to is string {
  return typeof to === 'string'
    && (
      to === resolveLoginDestination(to, true)
      || to === resolveLoginDestination(to, false)
    )
}
