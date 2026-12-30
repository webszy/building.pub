import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'

const { Miniflare } = createRequire(realpathSync('node_modules/wrangler/package.json'))('miniflare')
const origin = 'https://local.example'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '#imports') return {
      shortCircuit: true, url: 'data:text/javascript,export const toWebRequest=e=>e.web.request,useRuntimeConfig=()=>({clerk:{}})',
    }
    if (specifier === '@clerk/nuxt/server') return {
      shortCircuit: true, url: 'data:text/javascript,export const clerkClient=()=>({users:{getUser:id=>globalThis.testClerkSnapshot ? globalThis.testClerkSnapshot(id) : {id}}})',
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
const claim = { ...target, action: 'claim', adultTermsAccepted: true, evidence: 'Project maintainer', sourceUrl: origin }
const edit = { ...target, action: 'edit', name: 'Review', summary: 'New', description: 'Changed' }
const project = { name: 'New', category: 'Design', stage: 'Building', projectUrl: origin }
const author = { profile: { name: 'New', type: 'Team', slug: 'new', headline: 'Team' },
  sourceUrl: origin, evidence: 'Author', evidenceUrl: origin }
const web = fields => ({ batchId: randomUUID(), relationship: 'creator', adultTermsAccepted: true, codes: [], contact: 'test@example.org', ...fields })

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

export { setup, origin, syncLocalUser, manage, review, publish, post, receipt, approve, profile, credits, target, claim, edit, project, author, web }
