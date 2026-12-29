// Staging requires its own outer access key, scoped to the staging API host.
import { readFileSync } from 'node:fs'

process.env.BUILDING_PUB_API_BASE_URL = 'https://building-pub-staging.cycceme.workers.dev/api/v1'
process.env.BUILDING_PUB_STAGING_KEY = readFileSync(new URL('../../.wrangler/staging/mcp', import.meta.url), 'utf8').trim()
await import('./server.mjs')
