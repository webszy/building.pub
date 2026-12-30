import assert from 'node:assert/strict'
import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createSubmitSession } from '../app/utils/submit-session.ts'
import { createAdminReviewSession } from '../app/utils/admin-review-session.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const requireFromWrangler = createRequire(realpathSync(new URL('../node_modules/wrangler/package.json', import.meta.url)))

test('native workerd, real D1 migrations and API handlers preserve the complete Submit review chain', { timeout: 60_000 }, async () => {
  const { build } = requireFromWrangler('esbuild')
  const bundled = await build({
    stdin: {
      contents: `
        Object.assign(globalThis, {
          defineEventHandler: handler => handler,
          getRequestHeader: (event, key) => event.web.request.headers.get(key),
          getHeader: (event, key) => event.web.request.headers.get(key),
          getRequestHost: () => 'building.pub',
          getRequestIP: () => '203.0.113.100',
          getRequestURL: event => new URL(event.web.request.url),
          getRouterParam: (event, key) => event.params[key],
          getQuery: event => Object.fromEntries(new URL(event.web.request.url).searchParams),
          setResponseHeader: () => {},
          setResponseStatus: (event, status) => { event.status = status },
        })
        export default {
          async fetch(request, env) {
            const url = new URL(request.url)
            const admin = request.headers.has('x-isolated-test-admin')
            const event = {
              web: { request }, status: 200,
              context: { cloudflare: { env: { ...env, METADATA_RATE_LIMITER: { limit: async () => ({ success: true }) } } }, auth: () => ({ isAuthenticated: admin, userId: admin ? 'clerk_test_admin' : undefined }) },
              params: { id: url.pathname.split('/')[4], slug: url.pathname.split('/')[3] },
            }
            let handler
            if (url.pathname === '/api/metadata/extract') handler = (await import('./server/api/metadata/extract.post.ts')).default
            else if (url.pathname === '/api/submissions') handler = (await import('./server/api/submissions/index.post.ts')).default
            else if (url.pathname === '/api/builders') handler = (await import('./server/api/builders/index.get.ts')).default
            else if (url.pathname.startsWith('/api/builders/')) handler = (await import('./server/api/builders/[slug].get.ts')).default
            else if (url.pathname === '/api/projects') handler = (await import('./server/api/projects/index.get.ts')).default
            else if (url.pathname.startsWith('/api/projects/')) handler = (await import('./server/api/projects/[slug].get.ts')).default
            else if (url.pathname === '/api/admin/attributions') handler = (await import('./server/api/admin/attributions.post.ts')).default
            else if (url.pathname === '/api/admin/builder-submissions') handler = (await import('./server/api/admin/builder-submissions/index.get.ts')).default
            else if (url.pathname.startsWith('/api/admin/builder-submissions/')) handler = (await import('./server/api/admin/builder-submissions/[id].post.ts')).default
            else if (url.pathname.endsWith('/approve')) handler = (await import('./server/api/admin/submissions/[id]/approve.post.ts')).default
            else if (url.pathname.endsWith('/reject')) handler = (await import('./server/api/admin/submissions/[id]/reject.post.ts')).default
            else if (url.pathname === '/api/admin/submissions') handler = (await import('./server/api/admin/submissions/index.get.ts')).default
            else handler = (await import('./server/api/admin/submissions/[id].get.ts')).default
            return Response.json(await handler(event), { status: event.status })
          },
        }
      `,
      resolveDir: root, sourcefile: 'isolated-submit-flow-worker.ts', loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', external: ['node:*', 'cloudflare:*'], write: false, logLevel: 'silent',
    plugins: [{ name: 'isolated-clerk-boundary', setup(build) {
      build.onResolve({ filter: /^@clerk\/nuxt\/server$/ }, () => ({ path: 'clerk', namespace: 'isolated-clerk' }))
      build.onLoad({ filter: /.*/, namespace: 'isolated-clerk' }, () => ({ contents: 'export function clerkClient(){return {users:{getUser:async id=>({id})}}}' }))
    } }],
  })
  const { Miniflare } = await import(requireFromWrangler.resolve('miniflare'))
  const worker = new Miniflare({
    cf: false,
    modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-07-28', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: 'isolated-submit-flow' }, d1Persist: false,
    outboundService: async () => new Response('<title>Native &amp; Metadata 🚀</title><meta name="description" content="Initial description"><meta property="og:image" content="/og.png"><link rel="icon" href="/favicon.ico">', { headers: { 'content-type': 'text/html' } }),
  })
  try {
    const database = await worker.getD1Database('DB')
    const migrations = readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => /^\d{4}.*\.sql$/.test(file)).sort()
    for (const filename of migrations) {
      const sql = readFileSync(new URL(`../drizzle/${filename}`, import.meta.url), 'utf8')
      for (const statement of sql.split('--> statement-breakpoint').map(part => part.trim()).filter(Boolean)) await database.prepare(statement).run()
      if (filename.startsWith('0002')) await database.prepare("INSERT INTO submissions(id,url,normalized_url,status,submitted_at) VALUES('legacy-runtime','https://legacy.example','https://legacy.example/','pending',1794009600)").run()
    }
    const legacy = await database.prepare("SELECT name, category, stage FROM submissions WHERE id = 'legacy-runtime'").first()
    assert.deepEqual(legacy, { name: null, category: null, stage: null })
    await database.prepare("INSERT INTO users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) VALUES('admin-runtime','clerk_test_admin','admin',1794009600,1794009600,1794009600)").run()
    const call = async (path, body, admin = false) => {
      const response = await worker.dispatchFetch(`https://building.pub${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://building.pub', ...(admin ? { 'x-isolated-test-admin': 'true' } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, body: await response.json() }
    }
    const session = createSubmitSession({
      extract: async url => {
        const result = await call('/api/metadata/extract', { url })
        assert.equal(result.status, 200, JSON.stringify(result.body))
        return result.body
      },
      submit: async body => (await call('/api/submissions', { ...body, adultTermsAccepted: true })).body,
    })
    session.update('projectUrl', 'https://native.example.com/app?ref=visitor')
    await session.extract()
    assert.equal(session.state.step, 'process', session.state.extractionError)
    assert.equal(session.state.draft.name, 'Native & Metadata 🚀')
    assert.equal(session.state.draft.previewImageUrl, 'https://native.example.com/og.png')
    assert.equal(session.state.draft.logoUrl, 'https://native.example.com/favicon.ico')
    assert.equal((await database.prepare('SELECT count(*) AS n FROM submissions').first()).n, 1)
    session.update('name', 'User final native name')
    session.update('tagline', 'User final native tagline')
    session.update('description', 'User final native description')
    session.update('category', 'Developer Tools')
    session.update('stage', 'Building')
    await session.submit()
    assert.equal(session.state.step, 'done')
    const id = session.state.confirmed.id
    assert.match(id, /^[\da-f-]{36}$/i)
    const saved = await database.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first()
    assert.equal(saved.name, 'User final native name')
    assert.equal(saved.description, 'User final native description')
    assert.equal(saved.status, 'pending')
    assert.equal(saved.project_id, null)
    assert.equal((await call('/api/projects')).body.data.total, 0)
    const loaded = await call(`/api/admin/submissions/${id}`, undefined, true)
    assert.equal(loaded.status, 200)
    const review = createAdminReviewSession()
    review.applyDetail(review.open(id), loaded.body.data)
    assert.equal(review.state.form.name, saved.name)
    assert.equal(review.state.form.description, saved.description)
    review.state.form.name = 'Admin native final name'
    review.state.form.slug = 'admin-native-final-name'
    const approved = await call(`/api/admin/submissions/${review.beginApprove()}/approve`, { ...review.state.form }, true)
    assert.equal(approved.status, 200)
    assert.equal(approved.body.success, true)
    const published = (await call('/api/projects')).body.data
    assert.equal(published.total, 1)
    assert.equal(published.projects[0].name, 'Admin native final name')
    assert.equal(published.projects[0].description, saved.description)
    assert.equal(published.projects[0].previewImageUrl, saved.preview_image_url)
    assert.equal(published.projects[0].claimStatus, 'unclaimed')
    const projectDetail = await call('/api/projects/admin-native-final-name')
    assert.equal(projectDetail.status, 200)
    assert.deepEqual(projectDetail.body, { success: true, data: published.projects[0] })
    assert.equal(projectDetail.body.data.claimStatus, 'unclaimed')
    await database.prepare("INSERT INTO projects(id,slug,name,website_url,normalized_url,category,stage,created_at,updated_at) VALUES('hidden-runtime','hidden-project','Hidden project','https://hidden.example','https://hidden.example/','Design','Building',1794009600,1794009600)").run()
    const missingDetail = await call('/api/projects/missing-project')
    assert.equal(missingDetail.status, 404)
    assert.deepEqual(missingDetail.body, { success: false, data: null, code: 'NOT_FOUND' })
    assert.deepEqual(await call('/api/projects/hidden-project'), missingDetail)
    assert.deepEqual(await call('/api/projects/Invalid--Slug'), missingDetail)
    assert.deepEqual(projectDetail.body.data.builders, [])
    assert.equal((await call('/api/builders')).body.data.total, 0)
    await database.prepare("INSERT INTO builders(id,slug,name,created_at,published_at) VALUES('studio','studio','Studio',1,1)").run()
    await database.prepare("INSERT INTO project_builders(project_id,builder_id) VALUES(?,'studio')").bind(published.projects[0].id).run()
    assert.equal((await call('/api/builders/studio')).status, 404)
    await database.prepare("UPDATE project_builders SET verified_at=unixepoch() WHERE builder_id='studio'").run()
    // Unknown profiles require consent even after a verified credit. Teams can appear directly.
    assert.equal((await call('/api/builders/studio')).status, 404)
    await database.prepare("UPDATE builders SET type='Team' WHERE id='studio'").run()
    const studio = (await call('/api/builders/studio')).body.data
    assert.equal(studio.projectCount, 1)
    assert.equal(studio.projects[0].id, published.projects[0].id)
    assert.equal(studio.projects[0].claimStatus, 'unclaimed')
    const attributed = (await call('/api/projects/admin-native-final-name')).body.data
    assert.equal(attributed.builders[0].slug, 'studio')
    assert.equal(attributed.claimStatus, 'unclaimed')
    const linked = await database.prepare('SELECT status, project_id, reviewed_by FROM submissions WHERE id = ?').bind(id).first()
    assert.equal(linked.status, 'approved')
    assert.equal(linked.project_id, published.projects[0].id)
    assert.equal(linked.reviewed_by, 'admin-runtime')
    const conflict = await call('/api/submissions', { adultTermsAccepted: true, projectUrl: session.state.draft.projectUrl })
    assert.equal(conflict.status, 409)
    assert.equal(conflict.body.code, 'ALREADY_PUBLISHED')
    const duplicates = await Promise.all([
      call('/api/submissions', { adultTermsAccepted: true, projectUrl: 'https://concurrent-native.example.com/app/' }),
      call('/api/submissions', { adultTermsAccepted: true, projectUrl: 'https://concurrent-native.example.com/app?utm_source=other' }),
    ])
    assert.deepEqual(duplicates.map(result => result.status).sort(), [201, 409])
    assert.equal(duplicates.find(result => result.status === 409).body.code, 'ALREADY_PENDING')
    assert.equal((await database.prepare("SELECT count(*) AS n FROM submissions WHERE normalized_url = 'https://concurrent-native.example.com/app' AND status = 'pending'").first()).n, 1)
    const rejected = await call('/api/submissions', { adultTermsAccepted: true, projectUrl: 'https://rejected-native.example' })
    assert.equal(rejected.status, 201)
    await call(`/api/admin/submissions/${rejected.body.data.id}/reject`, {}, true)
    assert.equal((await call('/api/projects')).body.data.total, 1)
    assert.equal((await database.prepare("SELECT count(*) AS n FROM submissions WHERE status = 'pending'").first()).n, 2)
    assert.equal((await database.prepare("SELECT count(*) AS n FROM submissions WHERE status = 'rejected'").first()).n, 1)

    const joint = await call('/api/submissions', {
      adultTermsAccepted: true,
      projectUrl: 'https://joint.example',
      author: {
        profile: { name: 'Pair', slug: 'pair', type: 'Team', websiteUrl: 'https://pair.example' },
        sourceUrl: 'https://source.example', evidence: 'private proof',
      },
    })
    assert.equal(joint.status, 201)
    const queue = await call('/api/admin/builder-submissions?status=pending', undefined, true)
    const candidate = queue.body.data.items[0]
    assert.equal(candidate.projectSubmissionId, joint.body.data.id)
    const endpoint = `/api/admin/builder-submissions/${candidate.id}`
    const approvals = await Promise.all(['one', 'two'].map(name => call(endpoint, {
      action: 'approve', profile: { ...candidate.profile, slug: 'pair-' + name },
    }, true)))
    assert.deepEqual(approvals.map(result => result.status).sort(), [200, 409])
    const builderId = approvals.find(result => result.status === 200).body.data.builderId
    assert.equal((await database.prepare("SELECT count(*) AS n FROM builders WHERE name='Pair'").first()).n, 1)
    assert.equal((await call('/api/builders')).body.data.total, 1)
    const work = await call(`/api/admin/submissions/${joint.body.data.id}/approve`, {
      ...review.state.form, websiteUrl: 'https://joint.example', slug: 'joint',
    }, true)
    assert.equal(work.status, 200)
    const proof = { action: 'verify', builderId, evidence: 'verified proof' }
    const collision = await call('/api/admin/attributions', { ...proof, projectId: linked.project_id }, true)
    assert.equal(collision.status, 409)
    assert.equal((await database.prepare("SELECT published_at FROM builders WHERE id=?").bind(builderId).first()).published_at, null)
    const verified = await call('/api/admin/attributions', { ...proof, projectId: work.body.data.projectId }, true)
    assert.equal(verified.status, 200)
    assert.equal((await call('/api/projects/joint')).body.data.builders[0].id, builderId)
    assert.equal((await call('/api/builders')).body.data.total, 2)
  }
  finally { await worker.dispose() }
})
