// Run only after the staging build and validation. Never load .env.production.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectDeploymentIssues } from '../check-deployment.mjs'
import { parseEnv } from 'node:util'

const config = 'wrangler.staging.jsonc'
const target = JSON.parse(readFileSync(config, 'utf8'))
const name = 'building-pub-staging'
const url = 'https://building-pub-staging.cycceme.workers.dev'
const queue = 'building-pub-staging-submissions'
assert.equal(target.name, name)
assert.equal(target.main, 'scripts/staging/worker.mjs')
assert.equal(target.vars.APP_ENVIRONMENT, 'staging')
assert.equal(target.vars.APP_URL, url)
assert.equal(target.vars.NUXT_PUBLIC_SITE_URL, url)
assert.ok(target.account_id.endsWith('dcffe6') && !target.env && !target.route && !target.build)
assert.deepEqual(target.routes, [])
assert.equal(target.preview_urls, false)
assert.deepEqual(target.assets, { binding: 'ASSETS', directory: '.output/public', run_worker_first: true })
assert.deepEqual(target.d1_databases, [{ binding: 'DB', database_name: 'building-pub-staging-db',
  database_id: '05254927-2ef5-405c-bdb4-615f8ac5ba07', migrations_dir: 'drizzle' }])
assert.deepEqual(target.queues, { producers: [{ binding: 'INTAKE_QUEUE', queue }],
  consumers: [{ queue, max_batch_size: 1, max_batch_timeout: 1, max_concurrency: 1, max_retries: 5 }] })
for (const key of ['NUXT_CREEM_PAYMENT_ENABLED', 'NUXT_PUBLIC_CREEM_PAYMENT_ENABLED', 'ADS_ENABLED', 'NUXT_PUBLIC_ADS_ENABLED']) {
  assert.equal(target.vars[key], 'false')
}
assert.ok(!existsSync('.wrangler/deploy/config.json'))
const dev = parseEnv(readFileSync('.env.development', 'utf8'))
const credentials = {
  CLERK_WEBHOOK_SIGNING_SECRET: dev.CLERK_WEBHOOK_SIGNING_SECRET,
  PUBLICATION_EMAIL_ENABLED: dev.PUBLICATION_EMAIL_ENABLED,
  PUBLICATION_EMAIL_FROM: dev.PUBLICATION_EMAIL_FROM,
  NUXT_CLERK_SECRET_KEY: dev.NUXT_CLERK_SECRET_KEY,
  NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: dev.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
}
assert.ok(credentials.NUXT_CLERK_SECRET_KEY?.startsWith('sk_test_') && credentials.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_'))
const dir = '.wrangler/staging'
if (!existsSync(dir)) {
  mkdirSync(dir, { mode: 0o700 })
  for (const key of ['browser', 'mcp']) writeFileSync(join(dir, key), randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' })
}
assert.equal(statSync(dir).mode & 0o077, 0)
for (const [key, file] of [['STAGING_BROWSER_PASSWORD', 'browser'], ['STAGING_MCP_KEY', 'mcp']]) {
  const value = readFileSync(join(dir, file), 'utf8')
  assert.ok(/^[0-9a-f]{64}$/.test(value))
  credentials[key] = value
}
assert.ok(credentials.STAGING_BROWSER_PASSWORD !== credentials.STAGING_MCP_KEY)
// Never persist a recipient in the tracked Worker config or make staging an unrestricted sender.
const recipient = dev.STAGING_EMAIL_RECIPIENT
assert.ok(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient ?? ''), 'Set an authorized STAGING_EMAIL_RECIPIENT')
target.send_email = [{ name: 'PUBLICATION_EMAIL', destination_address: recipient }]
const production = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
const issues = collectDeploymentIssues(target, credentials, 'staging', production)
if (issues.length) throw new Error(issues.join('\n'))
for (const file of readdirSync('.output', { recursive: true })) {
  const path = join('.output', file)
  if (!statSync(path).isFile()) continue
  const bytes = readFileSync(path)
  assert.ok(![credentials.CLERK_WEBHOOK_SIGNING_SECRET, credentials.NUXT_CLERK_SECRET_KEY,
    credentials.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY, credentials.STAGING_BROWSER_PASSWORD, credentials.STAGING_MCP_KEY,
    recipient, credentials.PUBLICATION_EMAIL_FROM].some(secret => bytes.includes(secret)), 'Unexpected credentials in output')
}
const temporary = mkdtempSync(join(tmpdir(), 'building-staging-'))
try {
  const file = join(temporary, 'secrets.json')
  writeFileSync(file, JSON.stringify(credentials), { mode: 0o600, flag: 'wx' })
  // Wrangler resolves entry points, assets and migrations relative to its config file.
  const restricted = join(temporary, 'wrangler.jsonc')
  target.main = join(process.cwd(), target.main)
  target.assets.directory = join(process.cwd(), target.assets.directory)
  target.d1_databases[0].migrations_dir = join(process.cwd(), target.d1_databases[0].migrations_dir)
  writeFileSync(restricted, JSON.stringify(target), { mode: 0o600, flag: 'wx' })
  const args = ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', restricted, '--name', name, '--no-autoconfig', '--secrets-file', file]
  if (process.argv[2] !== '--deploy') args.push('--dry-run')
  const result = spawnSync(process.execPath, args, { stdio: 'inherit',
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: target.account_id, WRANGLER_LOG_SANITIZE: 'true',
      WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: join(temporary, 'wrangler.log') } })
  process.exitCode = result.status ?? 1
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
