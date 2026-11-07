import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { collectDeploymentIssues } from './check-deployment.mjs'

const clerkEnv = {
  NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_example',
  NUXT_CLERK_SECRET_KEY: 'sk_test_example',
}

function productionConfig(ratelimits) {
  return {
    d1_databases: [{ database_id: '17454c65-e248-4d6e-90e3-8c27716d02cc' }],
    vars: {
      APP_ENVIRONMENT: 'production',
      APP_URL: 'https://building.pub',
      NUXT_PUBLIC_SITE_URL: 'https://building.pub',
    },
    ratelimits,
  }
}

const limiter = {
  name: 'METADATA_RATE_LIMITER',
  namespace_id: '1847293601',
  simple: { limit: 30, period: 60 },
}

test('deployment check accepts the metadata rate limit binding and reports when it is missing', () => {
  assert.deepEqual(collectDeploymentIssues(productionConfig([limiter]), clerkEnv), [])

  const missing = collectDeploymentIssues(productionConfig(undefined), clerkEnv)
  assert.equal(missing.some(issue => issue.includes('METADATA_RATE_LIMITER')), true)

  const renamed = collectDeploymentIssues(productionConfig([{ ...limiter, name: 'OTHER' }]), clerkEnv)
  assert.equal(renamed.some(issue => issue.includes('METADATA_RATE_LIMITER')), true)

  const loosened = collectDeploymentIssues(productionConfig([{ ...limiter, simple: { limit: 1000, period: 60 } }]), clerkEnv)
  assert.equal(loosened.some(issue => issue.includes('METADATA_RATE_LIMITER')), true)

  const real = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
  const example = JSON.parse(readFileSync(new URL('../wrangler.jsonc.example', import.meta.url), 'utf8'))
  for (const config of [real, example]) {
    const configured = config.ratelimits?.find(item => item.name === 'METADATA_RATE_LIMITER')
    assert.equal(configured.simple.limit, 30)
    assert.equal(configured.simple.period, 60)
    assert.equal(typeof configured.namespace_id, 'string')
    assert.ok(configured.namespace_id.length > 0)
  }
  const exampleIssues = collectDeploymentIssues(example, {})
  assert.equal(exampleIssues.some(issue => issue.includes('METADATA_RATE_LIMITER')), false)
})
