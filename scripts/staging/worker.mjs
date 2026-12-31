// Staging pages use normal app sessions. Keep the service endpoints and preview private.
import { timingSafeEqual } from 'node:crypto'
import app from '../../.output/server/index.mjs'

const origin = 'https://building-pub-staging.cycceme.workers.dev'
const protection = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
}

function matches(value, expected) {
  const actual = new TextEncoder().encode(value || '')
  const wanted = new TextEncoder().encode(expected)
  return actual.length === wanted.length && timingSafeEqual(actual, wanted)
}

export default {
  scheduled: (controller, env, ctx) => app.scheduled(controller, env, ctx),
  queue: (batch, env, ctx) => app.queue(batch, env, ctx),
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (env.APP_ENVIRONMENT !== 'staging' || env.APP_URL !== origin || url.origin !== origin
      || !env.STAGING_MCP_KEY) {
      return new Response(null, { status: 403, headers: protection })
    }
    const headers = new Headers(request.headers)
    const webhook = request.method === 'POST' && url.pathname === '/api/webhooks/clerk' && !url.search
    const mcp = request.method === 'POST' && url.pathname === '/api/mcp' && !url.search
    const v1 = /^\/api\/v1\/[a-zA-Z0-9_./%:-]+$/.test(url.pathname) && !/%(2e|2f|5c|25)/i.test(url.pathname)
    const preview = /^\/sitemap\.xml\/?$/i.test(url.pathname) && url.searchParams.has('preview')
    const service = (mcp || v1 || preview) && matches(headers.get('x-building-staging'), env.STAGING_MCP_KEY)
    const restricted = /^\/api\/(?:mcp|v1|webhooks)(?:\/|$)/i.test(url.pathname) || preview
    if (!webhook && !service && (restricted || headers.has('x-building-staging'))) {
      return new Response(null, { status: 401, headers: protection })
    }
    headers.delete('x-building-staging')
    headers.delete('x-forwarded-host')
    headers.delete('authorization')
    if (service || webhook) headers.delete('cookie')
    if (!webhook && /^\/api\/(?:ads|billing|webhooks|discover\/(?:activity|impressions))(?:\/|$)/i.test(url.pathname)) {
      return new Response(null, { status: 403, headers: protection })
    }

    const req = new Request(request, { headers })
    const asset = /^\/(?:_nuxt\/|fonts\/|media\/|Building-Brand-Kit\/|apple-touch-icon\.png$|favicon\.(?:svg|ico)$|site\.webmanifest$)/.test(url.pathname)
    try {
      const response = asset ? await env.ASSETS.fetch(req) : await app.fetch(req, env, ctx)
      const result = new Response(response.body, response)
      for (const [key, value] of Object.entries(protection)) result.headers.set(key, value)
      return result
    } catch {
      return new Response(null, { status: 500, headers: protection })
    }
  },
}
