import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Validate the target locally. Never print configuration values or probe a provider.
export function collectDeploymentIssues(config, env = process.env, target = 'production', other) {
  const issues = []
  const staging = target === 'staging'
  const vars = config.vars ?? {}
  const id = config.d1_databases?.find(item => item.binding === 'DB')?.database_id
  if (!id || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || /^0[-0]+$/.test(id)) {
    issues.push('Configure a real DB database_id.')
  }
  if (vars.APP_ENVIRONMENT !== target) issues.push('APP_ENVIRONMENT does not match the deployment target.')
  const origin = vars.APP_URL
  if (!(staging ? /^https:\/\/building-pub-staging\.[a-z0-9-]+\.workers\.dev$/.test(origin) : origin === 'https://building.pub')
    || (vars.NUXT_PUBLIC_SITE_URL && vars.NUXT_PUBLIC_SITE_URL !== origin)
    || (env.NUXT_PUBLIC_SITE_URL && env.NUXT_PUBLIC_SITE_URL !== origin)) {
    issues.push('APP_URL and public site origin must match the trusted environment.')
  }
  const expected = staging ? 'test' : 'live'
  if (!env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_' + expected + '_')
    || !env.NUXT_CLERK_SECRET_KEY?.startsWith('sk_' + expected + '_')) issues.push('Configure environment-specific Clerk credentials.')
  if (!/^whsec_\S+$/.test(env.CLERK_WEBHOOK_SIGNING_SECRET ?? '')) issues.push('Configure CLERK_WEBHOOK_SIGNING_SECRET.')
  const queue = config.queues?.producers?.find(item => item.binding === 'INTAKE_QUEUE')?.queue
  if (!queue || !config.queues?.consumers?.some(item => item.queue === queue && item.max_retries >= 4)) {
    issues.push('Configure INTAKE_QUEUE and a matching consumer with retries.')
  }
  if (!config.triggers?.crons?.includes('*/10 * * * *')) issues.push('Configure the maintenance cron.')
  const sender = config.send_email?.find(item => item.name === 'PUBLICATION_EMAIL')
  const from = env.PUBLICATION_EMAIL_FROM
  if (!sender || env.PUBLICATION_EMAIL_ENABLED !== 'true' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from ?? '')
    || (sender.allowed_sender_addresses && !sender.allowed_sender_addresses.includes(from))) {
    issues.push('Configure PUBLICATION_EMAIL, PUBLICATION_EMAIL_ENABLED and PUBLICATION_EMAIL_FROM.')
  }
  const restricted = !!sender?.destination_address || !!sender?.allowed_destination_addresses?.length
  if (staging && !restricted) issues.push('Restrict staging email to approved test recipients.')
  if (!staging && restricted) issues.push('Replace the staging mail restriction before public delivery.')
  if (staging && (!env.STAGING_BROWSER_PASSWORD || !env.STAGING_MCP_KEY || env.STAGING_BROWSER_PASSWORD === env.STAGING_MCP_KEY
    || config.main !== 'scripts/staging/worker.mjs' || !config.assets?.run_worker_first || config.routes?.length || config.preview_urls !== false)) {
    issues.push('Check staging perimeter, routes and independent staging credentials.')
  }
  if (other && (other.name === config.name || other.vars?.APP_URL === origin
    || other.d1_databases?.some(item => item.database_id === id)
    || (queue && [...(other.queues?.producers ?? []), ...(other.queues?.consumers ?? [])].some(item => item.queue === queue))
    || other.ratelimits?.some(item => config.ratelimits?.some(limit => limit.namespace_id === item.namespace_id)))) {
    issues.push('Worker, origin, D1, Queue and rate limit resources must be isolated.')
  }
  const limiter = Array.isArray(config.ratelimits)
    ? config.ratelimits.find(item => item && item.name === 'METADATA_RATE_LIMITER')
    : undefined
  const namespaceId = limiter?.namespace_id
  if (!limiter || typeof namespaceId !== 'string' || namespaceId.trim() === '' || limiter.simple?.limit !== 30 || limiter.simple?.period !== 60) {
    issues.push('Configure the METADATA_RATE_LIMITER ratelimit binding (30 requests per 60 seconds).')
  }
  return issues
}

function isDirectRun() {
  const entry = process.argv[1]
  if (!entry) return false
  return path.resolve(entry) === fileURLToPath(import.meta.url)
}

if (isDirectRun()) {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
  const staging = JSON.parse(readFileSync(new URL('../wrangler.staging.jsonc', import.meta.url), 'utf8'))
  const issues = collectDeploymentIssues(config, process.env, 'production', staging)
  if (issues.length) {
    console.error(issues.join('\n'))
    process.exit(1)
  }
  console.log('Deployment configuration checked. Ensure Worker secrets and D1 migrations are provisioned before deploying.')
}
