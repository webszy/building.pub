import { clerkMiddleware } from '@clerk/nuxt/server'

const authenticate = clerkMiddleware()
export default defineEventHandler((event) => {
  if (!useRuntimeConfig(event).public.clerkConfigured) return
  // The SDK's development handshake redirects fresh browsers off-site with the
  // original URL. These endpoints neither accept nor require a session.
  const { pathname } = getRequestURL(event)
  if (/^\/(?:mcp|llms\.txt)\/?$/.test(pathname)
    || /^\/(?:(?:api\/)?submission-result|api\/mcp|api\/v1|api\/webhooks\/clerk)(?:\/|$)/.test(pathname)) return
  return authenticate(event as unknown as Parameters<typeof authenticate>[0])
})
