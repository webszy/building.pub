import { verifyWebhook } from '@clerk/nuxt/webhooks'
import { runDatabaseOperation } from '../../database/client'
import { receiveAccountEvent } from '../../services/account-cleanup'
import { readStreamLimited } from '../../utils/request-guards'
import { DirectoryError } from '../../utils/directory-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  const env = event.context.cloudflare?.env as { CLERK_WEBHOOK_SIGNING_SECRET?: string } | undefined
  const signingSecret = env?.CLERK_WEBHOOK_SIGNING_SECRET
  if (!signingSecret) throw createError({ statusCode: 503 })
  if (!getRequestHeader(event, 'svix-signature')) throw createError({ statusCode: 400 })
  const length = getRequestHeader(event, 'content-length')
  if (length != null && (!/^\d+$/.test(length) || Number(length) > 65536)) throw createError({ statusCode: 413 })
  let message
  try {
    // Workers can forward a streamed delivery without Content-Length. Bound
    // the actual bytes and preserve the exact signed payload for Clerk.
    const request = event.context.cloudflare?.request ?? event.web?.request ?? toWebRequest(event)
    const bytes = await readStreamLimited(request.body, 65536)
    event.web = { ...event.web, request: new Request(request.url, {
      method: 'POST', headers: request.headers, body: new Uint8Array(bytes),
    }) }
    message = await verifyWebhook(event as unknown as Parameters<typeof verifyWebhook>[0], { signingSecret })
  } catch (error) {
    if (error instanceof DirectoryError && error.code === 'PAYLOAD_TOO_LARGE') throw createError({ statusCode: 413 })
    throw createError({ statusCode: 400 })
  }
  const deleted = message.type === 'user.deleted'
  if (deleted || (message.type === 'user.updated' && message.data.banned === true)) {
    const clerkUserId = message.data.id
    if (typeof clerkUserId !== 'string' || !clerkUserId.trim()) throw createError({ statusCode: 400 })
    try {
      await runDatabaseOperation(event, db => receiveAccountEvent(db, clerkUserId, deleted))
    } catch {
      console.error('[account-cleanup] verified delivery incomplete')
      throw createError({ statusCode: 503 })
    }
  }
  return { received: true }
})
