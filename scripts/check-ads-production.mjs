// Run after building with test-only X_CAPI_* markers. Never echo secret contents.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../.output/public/', import.meta.url))
const forbidden = ['NUXT_X_CONVERSION_API_ACCESS_TOKEN', 'X_CAPI_ACCESS_TOKEN', 'X_CAPI_CONSUMER_', 'ads-api.x.com/12/measurement', 'bp_test_capi_']
const files = readdirSync(root, { recursive: true }).map(path => join(root, path)).filter(path => statSync(path).isFile())
assert.ok(files.some(path => path.endsWith('.js')), 'Missing client bundle')
for (const path of files) {
  const bytes = readFileSync(path)
  assert.ok(!forbidden.some(marker => bytes.includes(marker)), 'Server Ads material found in ' + path)
}
console.log('Ads client isolation checked:', files.length, 'files')
