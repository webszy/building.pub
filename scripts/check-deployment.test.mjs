import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { collectDeploymentIssues } from './check-deployment.mjs'

const clerkEnv = {
  NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_fixture',
  NUXT_CLERK_SECRET_KEY: 'sk_live_fixture', CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_fixture',
  PUBLICATION_EMAIL_ENABLED: 'true', PUBLICATION_EMAIL_FROM: 'sender@fixture.example',
}

function productionConfig(ratelimits) {
  return {
    name: 'local-production-shape',
    send_email: [{ name: 'PUBLICATION_EMAIL' }],
    triggers: { crons: ['*/10 * * * *'] },
    queues: { producers: [{ binding: 'INTAKE_QUEUE', queue: 'fixture' }], consumers: [{ queue: 'fixture', max_retries: 5 }] },
    d1_databases: [{ binding: 'DB', database_id: '17454c65-e248-4d6e-90e3-8c27716d02cc' }],
    vars: {
      APP_ENVIRONMENT: 'production',
      APP_URL: 'https://building.pub',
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

test('queue, origin, lifecycle and mail gates reject incomplete or shared environments', () => {
  const config = productionConfig([limiter])
  for (const patch of [{ queues: {} }, { queues: { ...config.queues, consumers: [] } },
    { triggers: {} }, { send_email: [] }, { vars: { ...config.vars, APP_URL: 'https://other.example' } }]) {
    assert.ok(collectDeploymentIssues({ ...config, ...patch }, clerkEnv).length > 0)
  }
  for (const key of Object.keys(clerkEnv)) {
    assert.ok(collectDeploymentIssues(config, { ...clerkEnv, [key]: '' }).length > 0)
  }
  for (const prop of ['name', 'd1_databases', 'queues', 'ratelimits']) {
    assert.ok(collectDeploymentIssues(config, clerkEnv, 'production', { [prop]: config[prop] }).length > 0)
  }
  const staging = JSON.parse(readFileSync(new URL('../wrangler.staging.jsonc', import.meta.url), 'utf8'))
  staging.send_email = [{ name: 'PUBLICATION_EMAIL', destination_address: 'test@fixture.example' }]
  const env = { ...clerkEnv, NUXT_CLERK_SECRET_KEY: 'sk_test_fixture', NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    STAGING_MCP_KEY: crypto.randomUUID() }
  assert.deepEqual(collectDeploymentIssues(staging, env, 'staging'), [])
  assert.ok(collectDeploymentIssues(staging, { ...env, STAGING_MCP_KEY: '' }, 'staging').some(issue => issue.includes('service key')))
  delete staging.send_email[0].destination_address
  assert.ok(collectDeploymentIssues(staging, env, 'staging').some(issue => issue.includes('recipients')))
})
