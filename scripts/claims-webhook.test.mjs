import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { createTestDatabase } from './test-database.ts'

// Keep the installed Clerk / Standard Webhooks verifier. Replace only Nuxt's
// request adapter and the unrelated provider client that could make API calls.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '#imports') return {
      shortCircuit: true, url: 'data:text/javascript,export const toWebRequest=e=>e.web.request,useRuntimeConfig=()=>({clerk:{}})',
    }
    if (specifier === '@clerk/nuxt/server') return {
      shortCircuit: true, url: 'data:text/javascript,export function clerkClient(){throw Error("No external calls")}',
    }
    return next(specifier, context)
  },
})
Object.assign(globalThis, {
  defineEventHandler: handler => handler,
  getRequestHeader: (event, key) => event.web.request.headers.get(key),
  setResponseHeader: (event, key, value) => event.headers.set(key, value),
  createError: options => Object.assign(new Error('Webhook rejected'), options),
})
let webhook
try {
  webhook = (await import('../server/api/webhooks/clerk.post.ts')).default
} finally {
  hooks.deregister()
}

const subject = 'user_fixture'
function setup(t) {
  const { binding, sqlite, close } = createTestDatabase()
  t.after(close)
  sqlite.exec(`
    insert into users(id,clerk_user_id,primary_email,created_at,updated_at,last_seen_at)
      values ('member','user_fixture','member@local.example',1,1,1),('other','user_other',null,1,1,1);
    insert into builders(id,slug,name,created_at,published_at) values ('b','maker','Maker',1,1);
    insert into claim_requests(id,user_id,builder_id,status,evidence)
      values ('grant','member','b','approved','Private evidence');
    insert into publication_changes(id,claim_id,author,kind,target,operation)
      values ('change','grant','member','builder','b','withdraw');
  `)
  const key = randomBytes(32)
  const signingSecret = 'whsec_' + key.toString('base64')
  function sign(type, data, age = 0) {
    const body = JSON.stringify({ object: 'event', type, data })
    const id = 'msg_' + randomUUID()
    const timestamp = String(Math.floor(Date.now() / 1000) - age)
    const signature = createHmac('sha256', key).update([id, timestamp, body].join('.')).digest('base64')
    return { body, headers: { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature } }
  }
  async function send({ body, headers }, secret = signingSecret) {
    const request = new Request('https://local.example/api/webhooks/clerk', {
      method: 'POST', body, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), ...headers },
    })
    const event = { web: { request }, headers: new Headers(), context: { cloudflare: {
      request, env: { DB: binding, CLERK_WEBHOOK_SIGNING_SECRET: secret },
    } } }
    const result = await webhook(event)
    assert.deepEqual(result, { received: true })
    assert.match(event.headers.get('cache-control'), /no-store/)
  }
  const snapshot = sqlite.prepare(`
    select disabled_at, primary_email, c.status as claim, c.evidence, c.revision, p.status as change_status
    from users u join claim_requests c on u.id=c.user_id
    join publication_changes p on p.claim_id=c.id where u.id='member'
  `)
  const state = () => snapshot.get()
  return { sqlite, sign, send, state }
}

test('a verified Clerk deletion revokes the grant, cancels the change and safely accepts a repeated delivery', async (t) => {
  const { sqlite, sign, send, state } = setup(t)
  const deleted = sign('user.deleted', { id: subject, deleted: true })
  await send(deleted)
  const first = state()
  assert.ok(first.disabled_at)
  assert.equal(first.primary_email, null)
  assert.equal(first.evidence, null)
  assert.equal(first.claim, 'revoked')
  assert.equal(first.change_status, 'rejected')
  assert.equal(first.revision, 1)
  await send(deleted)
  assert.deepEqual(state(), first)
  assert.equal(sqlite.prepare("select disabled_at from users where id='other'").get().disabled_at, null)
  assert.equal(sqlite.prepare("select published_at from builders where id='b'").get().published_at, 1)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('only a signed ban disables the member on update, subsequent events cannot restore grants', async (t) => {
  const { sign, send, state } = setup(t)
  const before = state()
  await send(sign('user.updated', { id: subject, banned: false, first_name: '测试' }))
  await send(sign('user.deleted', { id: 'user_unknown' }))
  assert.deepEqual(state(), before)
  const ban = sign('user.updated', { id: subject, banned: true })
  await send(ban)
  const disabled = state()
  assert.ok(disabled.disabled_at)
  assert.equal(disabled.claim, 'revoked')
  assert.equal(disabled.change_status, 'rejected')
  assert.equal(disabled.primary_email, before.primary_email)
  await send(ban)
  await send(sign('user.updated', { id: subject, banned: false }))
  assert.deepEqual(state(), disabled)
  await send(sign('user.deleted', { id: subject, deleted: true }))
  assert.equal(state().primary_email, null)
  assert.equal(state().revision, 1)
})

test('missing configuration, tampered bodies, invalid or stale signatures and oversized requests have no effect', async (t) => {
  const { sign, send, state } = setup(t)
  const before = state()
  const deleted = sign('user.deleted', { id: subject })
  await assert.rejects(send(deleted, ''), { statusCode: 503 })
  await assert.rejects(send({ ...deleted, headers: {} }), { statusCode: 400 })
  await assert.rejects(send({ ...deleted, body: deleted.body + ' ' }), { statusCode: 400 })
  await assert.rejects(send({ ...deleted, headers: { ...deleted.headers, 'svix-signature': 'v1,AAAA' } }), { statusCode: 400 })
  await assert.rejects(send(sign('user.deleted', { id: subject }, 3600)), { statusCode: 400 })
  await assert.rejects(send(sign('user.deleted', { id: subject, padding: 'x'.repeat(65536) })), { statusCode: 413 })
  await assert.rejects(send(sign('user.deleted', {})), { statusCode: 400 })
  assert.deepEqual(state(), before)
})
