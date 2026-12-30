import assert from 'node:assert/strict'
import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const requireFromWrangler = createRequire(realpathSync(new URL('../node_modules/wrangler/package.json', import.meta.url)))

test('login completion persists the authenticated Clerk profile in native D1 before returning a destination', { timeout: 60_000 }, async (t) => {
  const { build } = requireFromWrangler('esbuild')
  const bundled = await build({
    stdin: {
      contents: `
        Object.assign(globalThis, {
          defineEventHandler: handler => handler,
          getQuery: event => Object.fromEntries(new URL(event.web.request.url).searchParams),
          setResponseHeader: (event, name, value) => event.headers.set(name, value),
          setResponseStatus: (event, status) => { event.status = status },
          createError: input => Object.assign(new Error(input.statusMessage), input),
        })
        export default {
          async fetch(request, env) {
            const userId = request.headers.get('x-isolated-user')
            const changed = request.headers.has('x-isolated-changed-profile')
            const bindings = { ...env }
            if (request.headers.has('x-isolated-missing-db')) delete bindings.DB
            const event = {
              web: { request }, headers: new Headers(), status: 200,
              context: {
                cloudflare: { env: bindings },
                auth: options => {
                  if (options?.acceptsToken !== 'session_token') throw new Error('Expected a Clerk session token')
                  return { isAuthenticated: !!userId, userId }
                },
                isolatedClerk: { users: { getUser: async id => {
                  if (request.headers.has('x-isolated-clerk-failure')) throw new Error('Isolated Clerk failure')
                  if (id !== userId) throw new Error('Clerk lookup must use the authenticated identity')
                  return {
                    id: request.headers.has('x-isolated-wrong-profile') ? 'different_clerk_user' : id,
                    firstName: changed ? ' Grace ' : ' Ada ', lastName: changed ? ' Hopper ' : ' Lovelace ',
                    username: changed ? 'grace' : 'ada', fullName: null,
                    imageUrl: changed ? 'https://example.com/grace.png' : 'https://example.com/ada.png',
                    primaryEmailAddressId: 'primary',
                    emailAddresses: [{ id: 'primary', emailAddress: changed ? 'grace@example.com' : 'ada@example.com', verification: { status: 'verified' } }],
                    createdAt: 1700000000000, updatedAt: changed ? 1700000002000 : 1700000001000,
                    publicMetadata: { role: 'admin' }, unsafeMetadata: { role: 'admin' },
                  }
                } } },
              },
            }
            try {
              const handler = (await import('./server/api/auth/redirect-target.get.ts')).default
              return Response.json(await handler(event), { status: event.status, headers: event.headers })
            } catch (error) {
              return Response.json({ code: 'LOGIN_SYNC_FAILED' }, { status: error.statusCode ?? 500, headers: event.headers })
            }
          },
        }
      `,
      resolveDir: root, sourcefile: 'isolated-login-flow-worker.ts', loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', external: ['node:*', 'cloudflare:*'], write: false, logLevel: 'silent',
    plugins: [{ name: 'isolated-clerk-profile', setup(build) {
      build.onResolve({ filter: /^@clerk\/nuxt\/server$/ }, () => ({ path: 'clerk', namespace: 'isolated-clerk' }))
      build.onLoad({ filter: /.*/, namespace: 'isolated-clerk' }, () => ({ contents: 'export function clerkClient(event){ return event.context.isolatedClerk }' }))
    } }],
  })
  const { Miniflare } = await import(requireFromWrangler.resolve('miniflare'))
  const worker = new Miniflare({
    cf: false,
    modules: true, script: bundled.outputFiles[0].text,
    compatibilityDate: '2026-07-28', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: 'isolated-auth-login' }, d1Persist: false,
    outboundService: async () => { throw new Error('External network is disabled for login tests') },
  })
  try {
    const database = await worker.getD1Database('DB')
    for (const filename of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => /^\d{4}.*\.sql$/.test(file)).sort()) {
      const sql = readFileSync(new URL(`../drizzle/${filename}`, import.meta.url), 'utf8')
      for (const statement of sql.split('--> statement-breakpoint').map(part => part.trim()).filter(Boolean)) await database.prepare(statement).run()
    }
    const call = async (path = '/api/auth/redirect-target', userId = 'clerk_test_login', flags = []) => {
      const response = await worker.dispatchFetch(`https://building.pub${path}`, {
        headers: { ...(userId ? { 'x-isolated-user': userId } : {}), ...Object.fromEntries(flags.map(flag => [`x-isolated-${flag}`, 'true'])) },
      })
      return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() }
    }
    const row = id => database.prepare('SELECT * FROM users WHERE clerk_user_id = ?').bind(id).first()

    await t.test('anonymous requests never write a local user or receive a destination', async () => {
      const result = await call('/api/auth/redirect-target', null)
      assert.equal(result.status, 401)
      assert.equal('to' in result.body, false)
      assert.equal((await database.prepare('SELECT count(*) AS n FROM users').first()).n, 0)
    })

    await t.test('first login stores every supported profile field and both login/seen timestamps', async () => {
      const result = await call('/api/auth/redirect-target?clerkUserId=attacker&role=admin')
      assert.equal(result.status, 200)
      assert.equal(result.cacheControl, 'no-store')
      assert.deepEqual(result.body, { to: '/' })
      const saved = await row('clerk_test_login')
      assert.match(saved.id, /^[\da-f-]{36}$/i)
      assert.equal(saved.primary_email, 'ada@example.com')
      assert.equal(saved.email_verified, 1)
      assert.equal(saved.first_name, 'Ada')
      assert.equal(saved.last_name, 'Lovelace')
      assert.equal(saved.display_name, 'Ada Lovelace')
      assert.equal(saved.username, 'ada')
      assert.equal(saved.avatar_url, 'https://example.com/ada.png')
      assert.equal(saved.clerk_created_at, 1700000000)
      assert.equal(saved.clerk_updated_at, 1700000001)
      assert.ok(saved.last_login_at > 1700000000)
      assert.equal(saved.last_login_at, saved.last_seen_at)
      assert.equal(saved.last_login_at, saved.updated_at)
      assert.equal(saved.created_at, saved.updated_at)
      assert.equal(saved.role, 'user')
      assert.equal(await row('attacker'), null)
    })

    await t.test('returning login refreshes profile while preserving local identity, role and original creation times', async () => {
      const original = await row('clerk_test_login')
      await database.prepare("UPDATE users SET role='admin', created_at=1000, clerk_created_at=2000, last_login_at=3000 WHERE clerk_user_id=?").bind('clerk_test_login').run()
      const result = await call('/api/auth/redirect-target', 'clerk_test_login', ['changed-profile'])
      assert.deepEqual(result.body, { to: '/admin/projects' })
      const saved = await row('clerk_test_login')
      assert.equal(saved.id, original.id)
      assert.equal(saved.role, 'admin')
      assert.equal(saved.created_at, 1000)
      assert.equal(saved.clerk_created_at, 2000)
      assert.equal(saved.primary_email, 'grace@example.com')
      assert.equal(saved.display_name, 'Grace Hopper')
      assert.equal(saved.username, 'grace')
      assert.equal(saved.avatar_url, 'https://example.com/grace.png')
      assert.equal(saved.clerk_updated_at, 1700000002)
      assert.ok(saved.last_login_at > 3000)
      assert.equal((await database.prepare('SELECT count(*) AS n FROM users').first()).n, 1)
    })

    await t.test('repeated completion requests keep one user and a server-validated return path', async () => {
      const responses = await Promise.all(Array.from({ length: 3 }, () => call('/api/auth/redirect-target?returnTo=%2Fdirectory', 'clerk_test_repeat')))
      for (const response of responses) assert.deepEqual(response.body, { to: '/directory' })
      assert.equal((await database.prepare('SELECT count(*) AS n FROM users WHERE clerk_user_id=?').bind('clerk_test_repeat').first()).n, 1)
    })

    await t.test('Clerk failure, a missing D1 binding and an incorrect profile identity never return a destination', async () => {
      for (const [flag, status] of [['clerk-failure', 503], ['missing-db', 503], ['wrong-profile', 500]]) {
        const userId = `clerk_test_${flag}`
        const result = await call('/api/auth/redirect-target', userId, [flag])
        assert.equal(result.status, status, flag)
        assert.equal('to' in result.body, false)
        assert.equal(await row(userId), null)
      }
      assert.equal(await row('different_clerk_user'), null)
    })

    await t.test('an actual D1 write failure cannot report successful login completion', async () => {
      await database.prepare("CREATE TRIGGER fail_auth_write BEFORE INSERT ON users WHEN NEW.clerk_user_id='clerk_test_db_fail' BEGIN SELECT RAISE(ABORT, 'forced auth write failure'); END").run()
      const result = await call('/api/auth/redirect-target', 'clerk_test_db_fail')
      assert.equal(result.status, 500)
      assert.equal('to' in result.body, false)
      assert.equal(await row('clerk_test_db_fail'), null)
    })
  }
  finally { await worker.dispose() }
})
