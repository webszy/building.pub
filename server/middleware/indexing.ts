import { resolveTrustedAppOrigin } from '../utils/zBilling/application/create-checkout'
import { siteBrand } from '../../shared/site'
import { runDatabaseOperation } from '../database/client'
import { getPublishedProjectBySlug } from '../services/projects'

export default defineEventHandler(async (event) => {
  const env = event.context.cloudflare?.env as Record<string, unknown> | undefined
  const request = event.context.cloudflare?.request
  // Fail closed for local builds, preview domains and absent bindings.
  event.context.allowIndex = !import.meta.dev && env?.APP_ENVIRONMENT === 'production'
    && !!request && new URL(request.url).origin === siteBrand.canonicalOrigin
  if (env?.APP_ENVIRONMENT === 'staging' && typeof env.APP_URL === 'string' && request
    && /^https:\/\/building-pub-staging\.[a-z0-9-]+\.workers\.dev$/.test(env.APP_URL)
    && new URL(request.url).origin === env.APP_URL) {
    event.context.previewOrigin = env.APP_URL
  }
  const { pathname: path, search } = getRequestURL(event)
  // A client-side return to Home needs the same trusted endpoint as /mcp.
  if (!/^\/(?:api|_nuxt|media|fonts)(?:\/|$)/.test(path)) {
    try { event.context.agentOrigin = resolveTrustedAppOrigin(event) } catch { event.context.agentOrigin = '' }
  }
  if (!event.context.allowIndex || /^\/(?:api|admin|manage|login|submissions|pricing)(?:\/|$)/.test(path)) {
    setResponseHeader(event, 'x-robots-tag', 'noindex, nofollow')
  }
  if (!path.startsWith('/_nuxt/')) setResponseHeader(event, 'cache-control', 'private, no-store')
  const legacy = /^\/(products|tools)\/([a-z0-9-]+)\/?$/i.exec(path)
  if (legacy) {
    const project = await runDatabaseOperation(event, db => getPublishedProjectBySlug(db, legacy[2]!))
    if (project) return sendRedirect(event, '/product/' + project.slug + search, 301)
  }
})
