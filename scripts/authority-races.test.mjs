import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'

const { Miniflare } = createRequire(realpathSync('node_modules/wrangler/package.json'))('miniflare')
const origin = 'https://local.example'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '#imports') return {
      shortCircuit: true, url: 'data:text/javascript,export const toWebRequest=e=>e.web.request,useRuntimeConfig=()=>({clerk:{}})',
    }
    if (specifier === '@clerk/nuxt/server') return {
      shortCircuit: true, url: 'data:text/javascript,export const clerkClient=()=>({users:{getUser:id=>globalThis.testClerkSnapshot(id)}})',
    }
    return next(specifier, context)
  },
})
Object.assign(globalThis, {
  defineEventHandler: handler => handler, getRequestHeader: (e, k) => e.web.request.headers.get(k),
  getRequestURL: e => new URL(e.web.request.url), getRequestHost: () => new URL(origin).host,
  getRequestIP: () => '192.0.2.1', getRouterParam: e => e.id, setResponseHeader() {},
  setResponseStatus: (e, status) => { e.status = status }, createError: options => Object.assign(new Error('Rejected'), options),
})
const webhook = (await import('../server/api/webhooks/clerk.post.ts')).default
const { syncLocalUser } = await import('../server/services/users.ts')
const manage = (await import('../server/api/manage.post.ts')).default
const review = (await import('../server/api/admin/claims.post.ts')).default
const publish = (await import('../server/api/admin/publication.post.ts')).default
const post = (await import('../server/api/submissions/web.post.ts')).default
const receipt = (await import('../server/api/submissions/receipt.post.ts')).default
const approve = (await import('../server/api/admin/submissions/[id]/approve.post.ts')).default
const profile = (await import('../server/api/admin/builder-submissions/[id].post.ts')).default
const credits = (await import('../server/api/admin/attributions.post.ts')).default
hooks.deregister()

const target = { kind: 'project', target: 'p', confirmed: true }
const claim = { ...target, action: 'claim', evidence: 'Project maintainer', sourceUrl: origin }
const edit = { ...target, action: 'edit', name: 'Review', summary: 'New', description: 'Changed' }
const project = { name: 'New', category: 'Design', stage: 'Building', projectUrl: origin }
const author = { profile: { name: 'New', type: 'Team', slug: 'new', headline: 'Team' },
  sourceUrl: origin, evidence: 'Author', evidenceUrl: origin }
const web = fields => ({ batchId: randomUUID(), relationship: 'creator', codes: [], contact: 'test@example.org', ...fields })

async function setup(t) {
  const mf = new Miniflare({
    cf: false, host: '127.0.0.1', port: 0, d1Persist: false, d1Databases: { DB: 'authority' },
    modules: true, script: 'export default { fetch: () => new Response(null, { status: 403 }) }',
    outboundService: () => new Response(null, { status: 403 }),
  })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
    const commands = readFileSync('drizzle/' + file, 'utf8').split('--> statement-breakpoint')
    await db.batch(commands.filter(s => s.trim()).map(s => db.prepare(s)))
  }
  const run = query => db.prepare(query).run()
  const value = async query => Object.values(await db.prepare(query).first())[0]
  await run(`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at)
    values ('a','user_a','user',1,1,1), ('b','user_b','user',1,1,1), ('r','user_r','admin',1,1,1)`)
  await run(`insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values ('p','project','Original','https://project.example','https://project.example/','Design','Building',1,1,1)`)
  const key = randomBytes(32)
  const binding = { prepare: sql => db.prepare(sql), batch: stmts => db.batch(stmts) }
  const env = { DB: binding, CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_' + key.toString('base64') }
  const event = (account, request = new Request(origin)) => ({
    web: { request }, status: 200, context: {
      auth: ({ acceptsToken }) => ({ isAuthenticated: !!account && acceptsToken === 'session_token', userId: 'user_' + account }),
      cloudflare: { request, env },
    },
  })
  const call = async (fn, account, payload, id) => {
    const req = new Request(origin, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(payload) })
    const e = { ...event(account, req), id }
    const result = await fn(e)
    return { ...result, status: e.status }
  }
  async function disable(account, deleted = true) {
    const body = JSON.stringify({ object: 'event', type: deleted ? 'user.deleted' : 'user.updated',
      data: { id: 'user_' + account, ...(deleted ? { deleted: true } : { banned: true }) } })
    const id = 'msg_' + randomUUID()
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = createHmac('sha256', key).update([id, timestamp, body].join('.')).digest('base64')
    const request = new Request(origin, { method: 'POST', body, headers: { 'content-type': 'application/json',
      'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature } })
    assert.ok((await webhook(event(null, request))).received)
  }
  // Interpose a complete second request just before the original batch reaches D1.
  function beforeBatch(fn) {
    const original = binding.batch
    binding.batch = async statements => {
      binding.batch = original
      await fn()
      return original(statements)
    }
  }
  function beforeSingleDecision(fn) {
    const original = binding.prepare
    binding.prepare = query => {
      const prepared = original(query)
      if (!/^(update|delete) /i.test(query)) return prepared
      binding.prepare = original
      // D1's single-statement returning path uses raw(), separate from batch().
      return { bind(...args) {
        const bound = prepared.bind(...args)
        return { async raw() { await fn(); return bound.raw() } }
      } }
    }
  }
  const grant = async () => {
    const request = await call(manage, 'a', claim)
    assert.ok(request.success)
    assert.ok((await call(review, 'r', { action: 'approve', id: request.data.id, revision: 0, confirmed: true })).success)
  }
  return { db, value, run, call, event, grant, beforeBatch, beforeSingleDecision, disable }
}

test('D1 rejects approval if the reviewer was removed after requireAdmin, before commit', async (t) => {
  const { call, grant, beforeBatch, disable, value } = await setup(t)
  await grant()
  const { data } = await call(manage, 'a', edit)
  const body = { ...target, action: 'approve', id: data.id }
  beforeBatch(() => disable('r'))
  const result = await call(publish, 'r', body)
  assert.ok([403, 409].includes(result.status))
  assert.equal(await value("select role from users where id='r'"), 'user')
  assert.equal(await value('select name from projects'), 'Original')
  assert.equal(await value("select count(*) from publication_changes where status='pending' and reviewer is null and decision_id is null"), 1)
  assert.equal((await call(publish, 'r', body)).status, 403)
})

test('D1 keeps a decision that committed before deletion, and rolls back a failed cleanup for redelivery', async (t) => {
  const { call, grant, disable, run, value } = await setup(t)
  await grant()
  const { data } = await call(manage, 'a', edit)
  assert.ok((await call(publish, 'r', { ...target, action: 'approve', id: data.id })).success)
  await disable('r')
  assert.equal(await value('select name from projects'), 'Review')
  await run("create trigger fail_cleanup before update of evidence on claim_requests begin select raise(abort, 'injected failure'); end")
  await assert.rejects(disable('a'))
  assert.equal(await value("select disabled_at from users where id='a'"), null)
  assert.equal(await value('select status from claim_requests'), 'approved')
  await run('drop trigger fail_cleanup')
  await disable('a')
  await disable('a')
  assert.equal(await value('select status from claim_requests'), 'revoked')
  assert.equal(await value('select evidence from claim_requests'), null)
  assert.equal(await value('select status from publication_changes'), 'approved')
  assert.equal(await value("select count(*) from submission_rate_limits where bucket_key='claim:a'"), 0)
})

test('D1 rejects late review batches after downgrade without creating a project, profile or credit', async (t) => {
  const { call, run, value, beforeBatch } = await setup(t)
  const result = await call(post, 'a', web({ project, author }))
  assert.equal(result.status, 201)
  const [p, b] = result.data.receipts
  await run("insert into builders(id,slug,name,created_at) values ('b','other','Other',1)")
  for (const [route, payload, id] of [
    [approve, { ...project, websiteUrl: origin, slug: 'new' }, p.id],
    [profile, { action: 'approve' }, b.id],
    [credits, { action: 'verify', projectId: 'p', builderId: 'b', evidence: 'Proof' }],
  ]) {
    beforeBatch(() => run("update users set role='user' where id='r'"))
    const decision = await call(route, 'r', payload, id)
    assert.ok([403, 409].includes(decision.status))
    assert.equal(await value("select role from users where id='r'"), 'user')
    await run("update users set role='admin' where id='r'")
  }
  assert.equal(await value('select count(*) from projects'), 1)
  assert.equal(await value('select count(*) from builders'), 1)
  assert.equal(await value('select count(*) from project_builders'), 0)
  assert.equal(await value('select status from builder_submissions'), 'pending')
  assert.equal(await value('select status from submissions'), 'pending')
})

test('D1 persists a disabled subject before a delayed first Clerk snapshot, for deletion and ban', async (t) => {
  const { call, event, disable, value } = await setup(t)
  t.after(() => { delete globalThis.testClerkSnapshot })
  for (const deleted of [true, false]) {
    const account = deleted ? 'deleted' : 'banned'
    const captured = Promise.withResolvers()
    const release = Promise.withResolvers()
    globalThis.testClerkSnapshot = async (id) => {
      captured.resolve()
      await release.promise
      return { id, createdAt: 1, updatedAt: 1, username: 'stale' }
    }
    const sync = syncLocalUser(event(account))
    await captured.promise
    await disable(account, deleted)
    release.resolve()
    await assert.rejects(sync, { code: 'UNAUTHORIZED' })
    await disable(account, deleted)
    assert.equal((await call(manage, account, claim)).status, 403)
  }
  assert.equal(await value('select count(*) from users where disabled_at is not null and username is null'), 2)
  assert.equal(await value('select count(*) from claim_requests'), 0)
})

test('D1 rolls back an entire late Web batch and preserves anonymous and independent owner records', async (t) => {
  const { db, call, disable, value, beforeBatch } = await setup(t)
  const change = { action: 'update', targetType: 'project', targetId: 'p', reason: 'Update', sourceUrl: origin }
  assert.equal((await call(post, 'a', web({ change }))).status, 201)
  assert.equal((await call(post, 'b', web({ change }))).status, 201)
  assert.equal((await call(post, null, web({ change, codes: ['a'.repeat(64)] }))).status, 201)
  beforeBatch(() => disable('a'))
  assert.equal((await call(post, 'a', web({ change: { ...change, action: 'removal' } }))).status, 403)
  beforeBatch(() => disable('b'))
  assert.equal((await call(post, 'b', web({ project, author }))).status, 403)
  assert.equal(await value('select count(*) from web_receipts'), 1)
  assert.equal(await value('select owner from web_receipts'), null)
  assert.equal(await value('select count(*) from submissions'), 0)
  assert.equal(await value('select count(*) from builder_submissions'), 0)
  assert.equal(await value("select attempt_count from submission_rate_limits where bucket_key='submission:global'"), 3)
  assert.deepEqual((await db.prepare('pragma foreign_key_check').all()).results, [])
})

test('D1 rejects a late private supplement even if a ban keeps the original receipt', async (t) => {
  const { call, value, beforeSingleDecision, disable } = await setup(t)
  const submitted = await call(post, 'a', web({ project }))
  const id = submitted.data.receipts[0].id
  const update = { id, action: 'supplement', reply: 'Private reply', revision: 0 }
  assert.equal((await call(receipt, 'b', update)).status, 404)
  beforeSingleDecision(() => disable('a', false))
  assert.equal((await call(receipt, 'a', update)).status, 409)
  assert.equal(await value('select count(*) from web_receipts'), 1)
  assert.equal(await value('select follow_up from submissions'), null)
  assert.equal((await call(receipt, 'a', { id, action: 'read' })).status, 403)
  await disable('a')
  assert.equal(await value('select count(*) from web_receipts'), 0)
  assert.equal(await value('select submitted_by from submissions'), null)
})

test('D1 single decisions recheck the reviewer for claim approval, rejection and unlink', async (t) => {
  const { call, value, run, beforeSingleDecision, beforeBatch } = await setup(t)
  const promote = () => run("update users set role='admin' where id='r'")
  const demote = () => run("update users set role='user' where id='r'")
  const application = await call(manage, 'a', claim)
  const decision = { action: 'approve', id: application.data.id, revision: 0, confirmed: true }
  beforeSingleDecision(demote)
  assert.equal((await call(review, 'r', decision)).success, false)
  assert.equal(await value("select role from users where id='r'"), 'user')
  assert.equal(await value('select status from claim_requests'), 'pending')
  await promote()
  assert.ok((await call(review, 'r', decision)).success)
  const { data } = await call(manage, 'a', edit)
  beforeSingleDecision(demote)
  assert.equal((await call(publish, 'r', { ...target, action: 'reject', id: data.id })).success, false)
  assert.equal(await value("select role from users where id='r'"), 'user')
  assert.equal(await value('select status from publication_changes'), 'pending')
  await promote()
  beforeBatch(demote)
  assert.equal((await call(review, 'r', { ...decision, action: 'revoke', revision: 1 })).success, false)
  assert.equal(await value("select role from users where id='r'"), 'user')
  assert.equal(await value('select status from claim_requests'), 'approved')
  assert.equal(await value('select status from publication_changes'), 'pending')
  await promote()
  await run("insert into builders(id,slug,name,created_at) values ('b','other','Other',1)")
  const link = { projectId: 'p', builderId: 'b' }
  assert.ok((await call(credits, 'r', { ...link, action: 'verify', evidence: 'Author' })).success)
  beforeSingleDecision(demote)
  assert.equal((await call(credits, 'r', { ...link, action: 'unlink' })).success, false)
  assert.equal(await value("select role from users where id='r'"), 'user')
  assert.equal(await value('select count(*) from project_builders'), 1)
})
