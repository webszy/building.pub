import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { applyTestMigrations, createTestDatabase, migrationFiles } from './test-database.ts'
import { getPublishedProjectBySlug, listPublishedProjects } from '../server/services/projects.ts'
import { getPublishedBuilderBySlug, listPublishedBuilders } from '../server/services/builders.ts'
import { sitemapEntries } from '../server/services/sitemap.ts'
import { builderMeta, productMeta } from '../shared/page-content.ts'
import { getSubmissionResult } from '../server/services/submission-result.ts'

const project = { kind: 'project', target: 'product-one' }
const other = { kind: 'project', target: 'product-two' }
const builder = { kind: 'builder', target: 'maker-one' }
const secondBuilder = { kind: 'builder', target: 'maker-two' }
const alice = 'member-alice'
const bob = 'member-bob'
const admin = 'site-admin'
const origin = 'https://building.pub'
const proof = { adultTermsAccepted: true, sourceUrl: 'https://one.example/control', evidence: 'Private evidence in the project maintainer list.' }
const edit = { ...project, action: 'edit', name: 'New public title', summary: 'Published summary', description: 'New public description', confirmed: true }

function fixture(t, files) {
  const db = createTestDatabase(files)
  t.after(db.close)
  db.sqlite.exec(`
    insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at,primary_email) values
      ('member-alice','clerk-alice','user',1,1,1,'member-alice@example.org'),
      ('member-bob','clerk-bob','user',1,1,1,'member-bob@example.org'),
      ('site-admin','clerk-admin','admin',1,1,1,null);
    insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at) values
      ('product-one','one','First','https://one.example','https://one.example/','Design','Building',1,1,1),
      ('product-two','two','Second','https://two.example','https://two.example/','Design','Building',1,1,1),
      ('draft','hidden','Not public','https://draft.example','https://draft.example/','Design','Building',null,1,1);
    insert into builders(type,id,slug,name,published_at,created_at) values
      ('Team','maker-one','author','Maker',1,1),('Team','maker-two','editor','Editor',1,1),('Team','no-credit','inactive','Other',1,1);
    insert into project_builders(project_id,builder_id,verified_at,verified_by,evidence) values
      ('product-one','maker-one',1,'site-admin','Private proof'),('product-two','maker-two',1,'site-admin','Private proof');
    update projects set updated_at=1;
    update builders set updated_at=1;
  `)
  return db
}

function publicOnly(value) {
  assert.doesNotMatch(JSON.stringify(value), /member-alice|member-bob|site-admin|clerk-|Private|claimId|userId|ownerUserId|reviewNote|\/control|@example\.org/)
}

test('0012 upgrade preserves users, reviewed resources, credits, submissions, decisions and private receipts without granting management', async (t) => {
  const previous = migrationFiles.findIndex(file => file.startsWith('0012_'))
  assert.ok(previous >= 0 && previous < migrationFiles.length - 1)
  const { database, sqlite } = fixture(t, migrationFiles.slice(0, previous + 1))
  sqlite.exec(`
    insert into submissions(id,url,normalized_url,status,project_id,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note)
      values('original','https://one.example','https://one.example/','approved','product-one','member-alice',1,'site-admin',2,'Private decision');
    insert into builder_submissions(id,slug,profile,source_url,project_submission_id,builder_id,status,submitted_by,submitted_at,reviewed_by,reviewed_at)
      values('paired','author','{}','https://one.example','original','maker-one','approved','member-bob',1,'site-admin',2);
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,contact)
      values('original','project','batch',0,'fingerprint','member-alice',1,'creator','member-alice@example.org');
    insert into agent_jobs(id,operation,idem_key,payload,state,created) values('queued','project','fixture','{}','queued',2);
    insert into submission_notifications(id,job_id,email,state,updated_at) values('queued','queued','member-alice@example.org','waiting',2);
    insert into publication_changes(id,kind,target,operation,status,author,reviewer,reviewed,decision_id)
      values('change','project','product-one','edit','approved','site-admin','site-admin',3,'decision');
  `)
  const history = ['users', 'projects', 'builders', 'project_builders', 'submissions', 'builder_submissions', 'web_receipts',
    'agent_jobs', 'submission_notifications', 'publication_changes'].map((table) => {
    const columns = sqlite.prepare('pragma table_info(' + table + ')').all().map(col => col.name)
    const select = 'select ' + columns.join(',') + ' from ' + table + ' order by 1,2'
    return { table, select, rows: sqlite.prepare(select).all() }
  })
  sqlite.exec('begin')
  applyTestMigrations(sqlite, migrationFiles.slice(previous + 1))
  sqlite.exec('commit')
  for (const { table, select, rows } of history) assert.deepEqual(sqlite.prepare(select).all(), rows, table)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
  assert.equal(sqlite.prepare('select count(*) n from claim_requests').get().n, 0)
  assert.equal(await getSubmissionResult(database, 'queued'), 'waiting')
  const work = await getPublishedProjectBySlug(database, 'one')
  const author = await getPublishedBuilderBySlug(database, 'author')
  assert.equal(work.claimStatus, 'unclaimed')
  assert.equal(author.claimStatus, 'unclaimed')
  assert.equal(work.builders[0].id, builder.target)
  assert.equal(author.projects[0].id, project.target)
  publicOnly([work, author])
})

// Only replace the provider boundary. Real controller, role, ownership and D1 checks run.
const routes = {}
async function loadControllers() {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@clerk/nuxt/server') return { shortCircuit: true, url: 'data:text/javascript,export function clerkClient(){return {users:{getUser:async id=>({id})}}}' }
      return next(specifier, context)
    },
  })
  Object.assign(globalThis, {
    defineEventHandler: fn => fn, getRequestHeader: (e, key) => e.web.request.headers.get(key),
    getRequestHost: () => 'building.pub', getRequestURL: e => new URL(e.web.request.url),
    getRequestIP: () => '192.0.2.10', getQuery: () => ({}), setResponseHeader() {},
    setResponseStatus: (e, status) => { e.status = status },
  })
  try {
    routes.mine = (await import('../server/api/manage.get.ts')).default
    routes.manage = (await import('../server/api/manage.post.ts')).default
    routes.list = (await import('../server/api/admin/claims.get.ts')).default
    routes.overview = (await import('../server/api/admin/overview.get.ts')).default
    routes.review = (await import('../server/api/admin/claims.post.ts')).default
    routes.publish = (await import('../server/api/admin/publication.post.ts')).default
  } finally {
    hooks.deregister()
  }
}

function setup(t) {
  const { database: db, binding, sqlite } = fixture(t)
  const paths = { mine: 'manage', manage: 'manage', list: 'admin/claims', review: 'admin/claims', publish: 'admin/publication', overview: 'admin/overview' }
  async function request(user, route, body, source = origin) {
    if (!routes.mine) await loadControllers()
    const clerk = { [alice]: 'clerk-alice', [bob]: 'clerk-bob', [admin]: 'clerk-admin' }[user]
    const headers = { origin: source, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.10' }
    const req = new Request(origin + '/api/' + paths[route], {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers,
    })
    const event = {
      status: 200, web: { request: req },
      context: {
        auth: ({ acceptsToken }) => ({ isAuthenticated: !!clerk && acceptsToken === 'session_token', userId: clerk }),
        cloudflare: { request: req, env: { DB: binding } },
      },
    }
    const result = await routes[route](event)
    return { ...result, status: event.status }
  }
  async function success(...args) {
    const result = await request(...args)
    assert.ok(result.success && result.status < 300, args[1] + ' ' + result.status + ' ' + result.code)
    return result.data
  }
  async function denied(...args) {
    const result = await request(...args)
    assert.ok(result.success === false && [400, 401, 403, 404, 409].includes(result.status), args[1] + ' ' + result.status + ' ' + result.code)
  }
  const claim = (user, target = project) => success(user, 'manage', { action: 'claim', ...target, ...proof, confirmed: true })
  const decide = (row, action = 'approve', revision = 0, extra = {}) =>
    success(admin, 'review', { action, id: row.id, revision, confirmed: true, ...extra })
  const mine = user => success(user, 'mine')
  const work = () => getPublishedProjectBySlug(db, 'one')
  const author = () => getPublishedBuilderBySlug(db, 'author')
  return { db, sqlite, request, success, denied, claim, decide, mine, work, author }
}

test('only admins can read overview counts and no private claim fields are included', async (t) => {
  const { claim, request, success, decide } = setup(t)
  const row = await claim(alice)
  assert.equal((await request(null, 'overview')).status, 401)
  assert.equal((await request(alice, 'overview')).status, 403)
  const counts = await success(admin, 'overview')
  assert.equal(counts.claims, 1)
  assert.equal(counts.projects, 2)
  assert.equal(counts.builders, 2)
  publicOnly(counts)
  await decide(row)
  assert.equal((await success(admin, 'overview')).claims, 0)
})

test('controllers reject unauthenticated requests, forged authority, cross-origin writes and ordinary user approvals', async (t) => {
  const { success, denied, claim, mine, work } = setup(t)
  const body = { ...proof, ...project, action: 'claim', confirmed: true }
  await denied(null, 'mine')
  await denied(null, 'manage', body)
  await denied(alice, 'manage', body, 'https://other.example')
  await denied(alice, 'manage', { ...body, userId: bob, status: 'approved' })
  await denied(alice, 'manage', edit)
  const row = await claim(alice)
  const decision = { action: 'approve', id: row.id, revision: 0, confirmed: true }
  await denied(null, 'review', decision)
  await denied(bob, 'list')
  await denied(alice, 'review', decision)
  await denied(admin, 'review', decision, 'https://other.example')
  await denied(bob, 'publish', { ...project, confirmed: true, action: 'withdraw' })
  assert.equal((await mine(alice)).resources.length, 0)
  assert.equal((await mine(bob)).claims.length, 0)
  assert.equal((await success(admin, 'list')).claims[0].status, 'pending')
  assert.equal((await work()).claimStatus, 'unclaimed')
})

test('claims require evidence, confirmation and a currently public entity', async (t) => {
  const { denied, mine } = setup(t)
  const body = { ...proof, ...project, action: 'claim', confirmed: true }
  for (const patch of [{ evidence: 'me' }, { sourceUrl: 'javascript:void(0)' }, { sourceUrl: '' }, { confirmed: false }, { adultTermsAccepted: false }, { adultTermsAccepted: undefined }]) {
    await denied(alice, 'manage', { ...body, ...patch })
  }
  for (const patch of [{ target: 'draft' }, { kind: 'builder', target: 'no-credit' }, { target: crypto.randomUUID() }]) {
    await denied(bob, 'manage', { ...body, ...patch })
  }
  assert.deepEqual((await mine(alice)).claims, [])
  assert.deepEqual((await mine(bob)).claims, [])
})

test('one pending claim per applicant, private review, scoped feedback and revision-bound supplements', async (t) => {
  const { claim, mine, success, denied, decide, work, author } = setup(t)
  const row = await claim(alice)
  assert.equal((await claim(alice)).id, row.id)
  const initial = (await success(admin, 'list')).claims
  assert.equal(initial.length, 1)
  assert.equal(initial[0].userId, alice)
  assert.equal(initial[0].evidence, proof.evidence)
  assert.equal(initial[0].sourceUrl, proof.sourceUrl)
  await denied(admin, 'review', { action: 'request', id: row.id, revision: 0, confirmed: true })
  const feedback = 'Show an updated maintainer notice.'
  await decide(row, 'request', 0, { feedback, note: 'Private reviewer note' })
  const own = await mine(alice)
  assert.equal(own.claims[0].status, 'needs_info')
  assert.equal(own.claims[0].feedback, feedback)
  assert.equal(own.claims[0].revision, 1)
  assert.doesNotMatch(JSON.stringify(own), /Private reviewer note/)
  assert.doesNotMatch(JSON.stringify(await mine(bob)), /maintainer|Private evidence|\/control/)
  const reply = { action: 'supplement', id: row.id, confirmed: true, revision: 1, ...proof, evidence: 'Updated proof in the official maintainer list.' }
  await denied(bob, 'manage', reply)
  await denied(alice, 'manage', { ...reply, revision: 0 })
  await success(alice, 'manage', reply)
  const latest = (await success(admin, 'list')).claims[0]
  assert.equal(latest.status, 'pending')
  assert.equal(latest.revision, 2)
  assert.equal(latest.evidence, reply.evidence)
  await denied(admin, 'review', { action: 'approve', id: row.id, revision: 0, confirmed: true })
  await decide(row, 'reject', 2, { feedback: 'Unable to verify.' })
  assert.equal((await mine(alice)).claims[0].status, 'rejected')
  assert.equal((await work()).claimStatus, 'unclaimed')
  publicOnly([await work(), await author()])
})

test('competing approvals grant one manager, stale decisions and disputes cannot transfer control', async (t) => {
  const { db, request, denied, claim, mine, work, author } = setup(t)
  const rows = [await claim(alice), await claim(bob)]
  const decisions = rows.map(row => ({ action: 'approve', id: row.id, revision: 0, confirmed: true }))
  const responses = await Promise.all(decisions.map(body => request(admin, 'review', body)))
  assert.equal(responses.filter(r => r.success).length, 1)
  const winner = responses[0].success ? alice : bob
  const loser = winner === alice ? bob : alice
  const lost = responses.find(r => !r.success)
  assert.ok([400, 403, 404, 409].includes(lost.status), 'competition must be handled without a database error')
  for (const decision of decisions) await denied(admin, 'review', decision)
  const manager = await mine(winner)
  assert.equal(manager.resources.length, 1)
  assert.equal(manager.resources[0].id, project.target)
  assert.equal((await mine(loser)).resources.length, 0)
  await denied(loser, 'manage', edit)
  await denied(loser, 'manage', { action: 'release', id: manager.resources[0].claimId, revision: 1, confirmed: true })
  assert.equal((await work()).claimStatus, 'claimed')
  assert.equal((await author()).claimStatus, 'unclaimed')
  const projects = await listPublishedProjects(db, { page: 1, pageSize: 20, sort: 'published' })
  assert.equal(projects.projects.find(p => p.id === project.target).claimStatus, 'claimed')
  assert.equal((await author()).projects[0].claimStatus, 'claimed')
  publicOnly([projects, await author()])
})

test('a dispute on a managed resource requires revocation and a fresh administrator decision', async (t) => {
  const { claim, success, denied, decide, mine } = setup(t)
  const first = await claim(alice)
  await decide(first)
  const dispute = await claim(bob)
  const competing = (await success(admin, 'list')).claims.find(c => c.id === dispute.id)
  assert.equal(competing.occupied, true)
  await denied(admin, 'review', { action: 'approve', id: dispute.id, revision: 0, confirmed: true })
  assert.equal((await mine(alice)).resources[0].id, project.target)
  assert.equal((await mine(bob)).resources.length, 0)
  await decide(first, 'revoke', 1)
  await decide(dispute)
  assert.equal((await mine(alice)).resources.length, 0)
  assert.equal((await mine(bob)).resources[0].id, project.target)
})

test('one user can manage multiple projects, but one builder, with independent grants and no new credits', async (t) => {
  const { db, sqlite, claim, decide, success, denied, mine, work, author } = setup(t)
  const credit = () => sqlite.prepare('select * from project_builders order by project_id').all()
  const before = credit()
  const first = await claim(alice, builder)
  const second = await claim(alice, secondBuilder)
  await decide(first)
  assert.equal((await author()).claimStatus, 'claimed')
  assert.equal((await work()).claimStatus, 'unclaimed')
  await denied(admin, 'review', { action: 'approve', id: second.id, revision: 0, confirmed: true })
  await denied(alice, 'manage', edit)
  await decide(await claim(alice))
  await decide(await claim(alice, other))
  const { resources } = await mine(alice)
  assert.equal(resources.filter(r => r.kind === 'project').length, 2)
  assert.equal(resources.filter(r => r.kind === 'builder').length, 1)
  assert.equal((await listPublishedBuilders(db)).builders.find(row => row.id === builder.target).claimStatus, 'claimed')
  await success(alice, 'manage', { action: 'release', id: first.id, revision: 1, confirmed: true })
  assert.equal((await author()).claimStatus, 'unclaimed')
  assert.equal((await work()).claimStatus, 'claimed')
  assert.deepEqual(credit(), before)
  publicOnly([await work(), await author()])
})

function approveChange(change, target = project) {
  return { ...target, action: 'approve', id: change.id, confirmed: true }
}

test('approved owners propose limited edits, only an administrator can publish the new SEO and public version', async (t) => {
  const { db, claim, decide, success, denied, mine, work, author } = setup(t)
  await decide(await claim(alice))
  const lastmod = async () => (await sitemapEntries(db)).find(row => row.path === '/product/one').changed.getTime()
  const previous = productMeta(await work())
  const changed = await lastmod()
  await denied(alice, 'manage', { ...edit, slug: 'other', websiteUrl: 'https://different.example' })
  await denied(alice, 'manage', { ...edit, ...builder })
  await denied(bob, 'manage', edit)
  const proposed = await success(alice, 'manage', edit)
  assert.equal((await mine(alice)).changes.find(c => c.id === proposed.id).status, 'pending')
  assert.equal((await mine(bob)).changes.length, 0)
  const decision = approveChange(proposed)
  await denied(alice, 'publish', decision)
  await denied(alice, 'manage', decision)
  await denied(admin, 'publish', { ...decision, ...other })
  assert.deepEqual(productMeta(await work()), previous)
  assert.equal(await lastmod(), changed)
  await success(admin, 'publish', decision)
  await denied(admin, 'publish', decision)
  assert.equal((await work()).name, edit.name)
  assert.equal((await author()).projects[0].name, edit.name)
  assert.match(productMeta(await work()).title, /New public title/)
  assert.equal(productMeta(await work()).description, edit.description)
  assert.ok(await lastmod() > changed)
  assert.equal((await mine(alice)).changes.find(c => c.id === proposed.id).status, 'approved')
  publicOnly(await work())
})

test('a builder owner edits only the profile, never its project, and waits for review', async (t) => {
  const { claim, decide, success, denied, author, work } = setup(t)
  await decide(await claim(bob, builder))
  await denied(bob, 'manage', edit)
  const body = { ...edit, ...builder, name: 'Updated maker' }
  await denied(bob, 'manage', { ...body, githubUrl: 'https://github.com/example' })
  const change = await success(bob, 'manage', body)
  assert.equal((await author()).name, 'Maker')
  await success(admin, 'publish', approveChange(change, builder))
  const profile = await author()
  assert.equal(profile.headline, edit.summary)
  assert.equal(profile.bio, edit.description)
  assert.match(builderMeta(profile).title, /Updated maker/)
  assert.equal((await work()).builders[0].name, 'Updated maker')
  assert.equal((await work()).claimStatus, 'unclaimed')
  publicOnly(profile)
})

test('withdrawal keeps the listing until approved, hides the last credit and prevents stale claim approval', async (t) => {
  const { db, claim, decide, success, denied, work, author } = setup(t)
  const applicant = await claim(bob, builder)
  await decide(await claim(alice))
  const withdrawal = { ...project, action: 'withdraw', confirmed: true }
  await denied(bob, 'manage', withdrawal)
  const request = await success(alice, 'manage', withdrawal)
  assert.equal((await work()).name, 'First')
  assert.ok(await author())
  await success(admin, 'publish', approveChange(request))
  assert.equal(await work(), null)
  assert.equal(await author(), null)
  assert.equal(productMeta(await work()).unavailable, true)
  assert.equal(builderMeta(await author()).unavailable, true)
  assert.deepEqual((await sitemapEntries(db)).map(row => row.path), ['/product/two', '/builder/editor'])
  await denied(admin, 'review', { id: applicant.id, action: 'approve', revision: 0, confirmed: true })
  await denied(alice, 'manage', edit)
  await denied(alice, 'manage', { ...withdrawal, action: 'restore' })
})

test('revocation invalidates pending edits even after a new manager takes over, and preserves content and credit', async (t) => {
  const { claim, decide, success, denied, mine, work, author } = setup(t)
  const granted = await claim(alice)
  await decide(granted)
  const old = await success(alice, 'manage', edit)
  await denied(admin, 'review', { action: 'revoke', id: granted.id, revision: 0, confirmed: true })
  await decide(granted, 'revoke', 1)
  assert.equal((await mine(alice)).resources.length, 0)
  assert.equal((await mine(alice)).claims[0].status, 'revoked')
  assert.equal((await work()).claimStatus, 'unclaimed')
  assert.equal((await author()).projects[0].id, project.target)
  await denied(alice, 'manage', edit)
  await denied(admin, 'publish', approveChange(old))
  await decide(await claim(bob))
  await denied(admin, 'publish', approveChange(old))
  await denied(alice, 'manage', edit)
  const fresh = await success(bob, 'manage', { ...edit, name: 'Current owner edit' })
  assert.equal((await work()).name, 'First')
  await success(admin, 'publish', approveChange(fresh))
  assert.equal((await work()).name, 'Current owner edit')
})

test('disabling an account blocks old sessions, cancels pending edits and revokes a grant exactly once', async (t) => {
  const { db, sqlite, claim, decide, success, denied, work } = setup(t)
  const row = await claim(alice)
  await decide(row)
  const editRequest = await success(alice, 'manage', edit)
  const { disableLocalAccount } = await import('../server/services/account-lifecycle.ts')
  await disableLocalAccount(db, alice, false)
  await disableLocalAccount(db, alice, false)
  await denied(alice, 'mine')
  await denied(alice, 'manage', { ...proof, ...other, action: 'claim', confirmed: true })
  await denied(admin, 'publish', approveChange(editRequest))
  assert.equal(sqlite.prepare('select revision from claim_requests where id=?').get(row.id).revision, 2)
  assert.equal(sqlite.prepare('select status from claim_requests where id=?').get(row.id).status, 'revoked')
  assert.equal(sqlite.prepare('select status from publication_changes where id=?').get(editRequest.id).status, 'rejected')
  assert.equal((await work()).claimStatus, 'unclaimed')
  await decide(await claim(bob))
})

test('local account removal invalidates stale sessions, pending claims and changes without deleting public work', async (t) => {
  const { db, sqlite, claim, decide, success, denied, work, author } = setup(t)
  await decide(await claim(alice))
  await decide(await claim(alice, builder))
  const pending = await claim(alice, other)
  const change = await success(alice, 'manage', edit)
  sqlite.exec(`
    insert into submissions(id,url,normalized_url,status,project_id,submitted_by,submitted_at,evidence,follow_up)
      values('mine','https://one.example','https://one.example/','approved','product-one','member-alice',1,'Private proof','{}');
    insert into builder_submissions(id,slug,profile,source_url,project_submission_id,status,submitted_by,submitted_at,evidence,follow_up)
      values('my-builder','other','{}','https://one.example','mine','pending','member-alice',1,'Private proof','{}');
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,contact)
    values('mine','project','batch',0,'private','member-alice',1,'creator','member-alice@example.org'),
      ('my-builder','builder','batch',1,'private','member-alice',1,'creator','member-alice@example.org'),
      ('theirs','project','other',0,'other','member-bob',1,'creator','member-bob@example.org');
  `)
  const { disableLocalAccount } = await import('../server/services/account-lifecycle.ts')
  await disableLocalAccount(db, alice, true)
  await denied(alice, 'mine')
  await denied(alice, 'manage', edit)
  await denied(admin, 'publish', approveChange(change))
  await denied(admin, 'review', { id: pending.id, action: 'approve', revision: 0, confirmed: true })
  const account = sqlite.prepare('select disabled_at, primary_email, clerk_user_id from users where id=?').get(alice)
  assert.ok(account.disabled_at)
  assert.equal(account.primary_email, null)
  assert.equal(account.clerk_user_id, 'clerk-alice')
  assert.equal(sqlite.prepare('select count(*) n from web_receipts where owner=?').get(alice).n, 0)
  assert.equal(sqlite.prepare('select count(*) n from web_receipts where owner=? and contact is not null').get(bob).n, 1)
  for (const [table, status] of [['submissions', 'approved'], ['builder_submissions', 'rejected']]) {
    const row = sqlite.prepare('select status,submitted_by,evidence,follow_up from ' + table).get()
    assert.deepEqual({ ...row }, { status, submitted_by: null, evidence: null, follow_up: null })
  }
  assert.equal(sqlite.prepare('select count(*) n from claim_requests where user_id=? and (evidence is not null or source_url is not null)').get(alice).n, 0)
  assert.equal((await author()).claimStatus, 'unclaimed')
  assert.equal((await work()).claimStatus, 'unclaimed')
  assert.equal((await work()).name, 'First')
  assert.equal((await work()).builders[0].id, builder.target)
  await decide(await claim(bob))
  assert.equal((await work()).claimStatus, 'claimed')
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('management service and public queries check the current local account, even before stale grants are cleaned up', async (t) => {
  const { database: db, sqlite } = fixture(t)
  const { manage, decideClaim, myManagement } = await import('../server/services/claims.ts')
  const { publication } = await import('../server/services/publication.ts')
  const grant = await manage(db, alice, { ...project, ...proof, action: 'claim', confirmed: true })
  const approval = { id: grant.id, action: 'approve', revision: 0, confirmed: true }
  await assert.rejects(decideClaim(db, alice, approval), { code: 'FORBIDDEN' })
  await assert.rejects(decideClaim(db, bob, approval))
  await decideClaim(db, admin, approval)
  const change = await manage(db, alice, edit)
  sqlite.prepare('update users set disabled_at=unixepoch() where id=?').run(alice)
  assert.equal((await myManagement(db, alice)).resources.length, 0)
  assert.equal((await getPublishedProjectBySlug(db, 'one')).claimStatus, 'unclaimed')
  await assert.rejects(manage(db, alice, { ...project, action: 'withdraw', confirmed: true }), { code: 'FORBIDDEN' })
  await assert.rejects(publication(db, admin, approveChange(change)), { code: 'STALE_REVISION' })
  assert.equal((await getPublishedProjectBySlug(db, 'one')).name, 'First')
  assert.equal(sqlite.prepare('select status from publication_changes where id=?').get(change.id).status, 'pending')
})

test('emergency withdrawal clears a pending edit by review and leaves an auditable restoration', async (t) => {
  const { sqlite, claim, decide, success, denied, work, author } = setup(t)
  await decide(await claim(alice))
  const candidate = await success(alice, 'manage', edit)
  const change = action => ({ ...project, action, confirmed: true })
  await denied(admin, 'publish', change('withdraw'))
  await success(admin, 'publish', { ...change('reject'), id: candidate.id })
  const withdrawal = await success(admin, 'publish', change('withdraw'))
  await denied(alice, 'publish', approveChange(withdrawal))
  await success(admin, 'publish', approveChange(withdrawal))
  assert.equal(await work(), null)
  assert.equal(await author(), null)
  const restoration = await success(admin, 'publish', change('restore'))
  await success(admin, 'publish', approveChange(restoration))
  assert.equal((await work()).name, 'First')
  assert.equal((await author()).id, builder.target)
  const rows = sqlite.prepare('select operation,status,reviewer,decision_id from publication_changes order by rowid').all()
  assert.deepEqual(rows.map(row => [row.operation, row.status, row.reviewer]), [
    ['edit', 'rejected', admin], ['withdraw', 'approved', admin], ['restore', 'approved', admin],
  ])
  assert.ok(rows[1].decision_id && rows[2].decision_id && rows[1].decision_id !== rows[2].decision_id)
})

test('claim buckets expire independently and only the deleted subject loses an active bucket', async (t) => {
  const { db, claim, sqlite } = setup(t)
  const { disableLocalAccount } = await import('../server/services/account-lifecycle.ts')
  const { createSubmission } = await import('../server/services/submissions.ts')
  await claim(alice)
  await claim(bob)
  const keys = () => sqlite.prepare("select bucket_key from submission_rate_limits where bucket_key like 'claim:%'").all().map(row => row.bucket_key)
  await disableLocalAccount(db, alice, true)
  assert.deepEqual(keys(), ['claim:' + bob])
  sqlite.exec("update submission_rate_limits set window_started_at=1 where bucket_key like 'claim:%'")
  await createSubmission(db, { projectUrl: 'https://neutral.example', bucketKey: 'test', now: new Date() })
  assert.deepEqual(keys(), [])
})
