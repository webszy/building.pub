import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { setTimeout as wait } from 'node:timers/promises'

// In-process test events only. No mock route, user session or admin switch in the app.
export async function reviewHandlers(db, env) {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@clerk/nuxt/server') return { shortCircuit: true, url: 'data:text/javascript,export function clerkClient(){return {users:{getUser:async id=>({id})}}}' }
      return next(specifier, context)
    },
  })
  Object.assign(globalThis, {
    defineEventHandler: fn => fn, getRequestHeader: (e, key) => e.web.request.headers.get(key),
    getRequestHost: () => 'building.pub', getRouterParam: e => e.id, setResponseHeader() {},
    setResponseStatus: (e, status) => { e.status = status }, getQuery: () => ({}),
  })
  const handlers = {
    detail: (await import('../server/api/admin/submissions/[id].get.ts')).default,
    project: (await import('../server/api/admin/submissions/[id]/approve.post.ts')).default,
    builder: (await import('../server/api/admin/builder-submissions/[id].post.ts')).default,
    credit: (await import('../server/api/admin/attributions.post.ts')).default,
    change: (await import('../server/api/admin/publication.post.ts')).default,
    claim: (await import('../server/api/admin/claims.post.ts')).default,
    manage: (await import('../server/api/manage.post.ts')).default,
    stats: (await import('../server/api/admin/analytics.get.ts')).default,
  }
  hooks.deregister()
  return async (kind, body, id, authorized = true) => {
    const read = kind === 'detail'
    const userId = kind === 'manage' ? 'qa-clerk-member' : 'test'
    const event = {
      id, context: { auth: () => ({ isAuthenticated: authorized, userId }), cloudflare: { env: { DB: db, ...env } } },
      web: { request: new Request(kind === 'manage' ? site + '/api/manage' : site + '/api/admin/', {
        method: read ? 'GET' : 'POST', headers: { origin: 'https://building.pub', 'content-type': 'application/json' },
        body: read ? undefined : JSON.stringify(body),
      }) },
    }
    const result = await handlers[kind](event)
    if (!authorized) return assert.equal(event.status, 401)
    assert.ok(result.success, kind + ' ' + result.code)
    return result.data
  }
}

// Even the production host used for SEO checks is routed directly into this local Worker.
const site = 'https://building.pub'
const emailLogo = site + '/Building-Brand-Kit/email/logo-bloom@3x.png'

function checkEmailLogo(html) {
  const images = html.match(/<img\b[^>]*>/gi)
  assert.equal(images?.length, 1)
  assert.ok(images[0].includes('src="' + emailLogo + '"'))
}

export function checkPrivacy(text) {
  assert.equal(/qa-(active|official|builder|other|member|clerk-member)|(?:one|two)\.example\/(contact|control)|Private proof/i.test(text), false,
    'Response exposed a test account, email, private source or proof')
}

const linkedData = /<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>/i

function graphFrom(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>[^]*?<\/script>/gi)].filter(([tag]) => linkedData.test(tag))
  assert.equal(scripts.length, 1, 'Expected one JSON-LD script')
  const text = scripts[0][0].replace(linkedData, '').replace(/<\/script>$/i, '')
  assert.doesNotMatch(text, /<|unsafe\(\)|utm_|submission-result|codeHash|reviewNote|claimId|userId|token|email|aggregateRating/i)
  const data = JSON.parse(text)
  assert.equal(data['@context'], 'https://schema.org')
  const graph = data['@graph']
  assert.ok(Array.isArray(graph) && graph.length > 0)
  const ids = graph.map(node => node['@id'])
  assert.ok(ids.every(id => id?.startsWith(site + '/')))
  assert.equal(new Set(ids).size, ids.length, 'Duplicate graph identifiers')
  return graph
}

function visibleBody(html) {
  return html.split('</head>')[1].replace(/<script\b[^>]*>[^]*?<\/script>|<!--[^]*?-->/gi, '')
}

async function checkDiscovery(read, preview) {
  const page = await read('/mcp')
  assert.match(page, /name="robots" content="index, follow"/)
  assert.match(page, /rel="canonical" href="https:\/\/building\.pub\/mcp"/)
  const docs = visibleBody(page)
  const schema = JSON.parse(await read('/api/v1/submission-schema')).data
  for (const [name, tool] of Object.entries(schema.tools)) {
    assert.ok(docs.includes(name) && docs.includes(tool.method + ' /api/v1' + tool.path), name)
  }
  assert.ok(docs.includes(site + '/api/mcp'))
  assert.match(docs, /Copy Prompt/)
  const navigation = await read('/llms.txt')
  for (const path of ['/directory', '/builders', '/mcp', '/api/mcp', '/api/v1/submission-schema', '/sitemap.xml']) {
    assert.ok(navigation.includes(site + path), path)
  }
  assert.doesNotMatch(navigation, /submission-result|\/admin|\/manage|localhost|example\.|workers\.dev/)
  assert.doesNotMatch(await read('/llms.txt', 200, preview), /https?:\/\//)
}

// Compare rendered HTML and metadata with independent HTTP reads and the connected MCP client.
async function listing(read, call, kind, slug, claimStatus, relations) {
  const project = kind === 'project'
  const path = (project ? '/product/' : '/builder/') + slug
  const canonical = site + path
  const html = await read(path)
  const body = visibleBody(html)
  const head = html.split('</head>')[0]
  for (const key of ['<title>', 'name="description"', 'name="robots"', 'rel="canonical"',
    'property="og:title"', 'property="og:image"', 'property="og:description"', 'property="og:url"',
    'name="twitter:card"', 'name="twitter:title"', 'name="twitter:image"', 'name="twitter:description"']) {
    assert.equal(head.split(key).length, 2, path + ' ' + key)
  }
  const graph = graphFrom(html)
  const page = graph.find(node => node['@id'] === canonical + '#page')
  const entity = graph.find(node => node['@id'] === canonical + '#' + kind)
  assert.equal(page?.['@type'], project ? 'WebPage' : 'ProfilePage')
  assert.equal(entity?.['@type'], project ? 'CreativeWork' : 'Organization')
  assert.equal(page.mainEntity['@id'], entity['@id'])
  assert.equal(page.url, canonical)
  assert.equal(entity.url, canonical)
  assert.ok(html.includes('rel="canonical" href="' + canonical + '"'))
  assert.match(html, /name="robots" content="index, follow"/)
  const endpoint = '/api/' + kind + 's/' + slug
  const alternate = html.match(/<link\b[^>]*rel="alternate"[^>]*>/g) ?? []
  assert.ok(alternate.some(tag => tag.includes('type="application/json"') && tag.includes('href="' + site + '/api/v1/' + kind + 's/slug:' + slug + '"')), endpoint)
  const dto = JSON.parse(await read(endpoint)).data
  const api = JSON.parse(await read('/api/v1/' + kind + 's/slug:' + slug)).data
  const mcp = (await call('get_' + kind, { idOrSlug: 'slug:' + slug })).data
  assert.deepEqual(mcp, api)
  assert.equal(dto.slug, slug)
  assert.equal(dto.claimStatus, claimStatus)
  assert.equal(entity.name, dto.name)
  assert.equal(page.name, dto.name)
  assert.equal(body.match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1].trim(), dto.name)
  assert.equal(page.dateModified, dto.updatedAt)
  assert.equal(page.datePublished, dto.publishedAt)
  assert.ok(body.includes('<time datetime="' + dto.updatedAt + '"'))
  assert.ok(Date.parse(dto.updatedAt) >= Date.parse(dto.publishedAt))
  assert.ok((await read('/sitemap.xml')).includes('<loc>' + canonical + '</loc><lastmod>' + dto.updatedAt + '</lastmod>'))
  assert.doesNotMatch(JSON.stringify(api), /Private draft|fixture\.example|userId|claimId|codeHash|reviewNote|submission-result/i)
  assert.doesNotMatch(html, /Private draft|fixture\.example|codeHash|reviewNote/)
  assert.ok(body.includes('href="' + dto.websiteUrl + '"'))
  const linked = project ? dto.builders : dto.projects
  assert.deepEqual(linked.map(row => row.slug).sort(), relations)
  const prefix = project ? '/builder/' : '/product/'
  const references = linked.map(row => ({
    '@id': site + prefix + row.slug + (project ? '#builder' : '#project'), name: row.name,
  }))
  for (const row of linked) {
    assert.ok(body.includes('href="' + prefix + row.slug + '"') && body.includes(row.name))
  }
  if (project) {
    assert.deepEqual(api, {
      id: dto.id, slug: dto.slug, name: dto.name, websiteUrl: dto.websiteUrl, publicUrl: canonical,
      category: dto.category, stage: dto.stage, updatedAt: dto.updatedAt,
      builders: linked.map(({ id, name, slug }) => ({ id, name, slug, publicUrl: site + '/builder/' + slug })),
    })
    assert.deepEqual(entity.creator, references.length ? references : undefined)
    if (!references.length) {
      assert.doesNotMatch(body, /href="\/builder\//)
      assert.doesNotMatch(JSON.stringify(graph), /#builder|"(creator|author)"/)
    }
    assert.ok(body.includes(dto.tagline))
    assert.equal(entity.sameAs, new URL(dto.websiteUrl).href)
    const description = dto.description.split('<')[0].trim()
    assert.equal(entity.description, description)
    assert.ok(body.includes(description) && html.includes('name="description" content="' + description + '"'))
  } else {
    assert.deepEqual(api, {
      id: dto.id, slug: dto.slug, name: dto.name, websiteUrl: dto.websiteUrl, publicUrl: canonical,
      updatedAt: dto.updatedAt, projectCount: dto.projectCount, page: 1, pageSize: 10,
      projects: linked.map(({ id, name, slug }) => ({ id, name, slug, publicUrl: site + '/product/' + slug })),
    })
    assert.equal(dto.projectCount, relations.length)
    assert.ok(body.includes(dto.bio) && body.includes(dto.headline))
    assert.equal(entity.description, dto.bio)
    assert.deepEqual(entity.sameAs, [new URL(dto.websiteUrl).href])
    assert.deepEqual(entity['@reverse']?.creator, references)
  }
  return { html, graph, dto }
}

// Reviewed projects have protected references. Exercise physical removal only on a
// separate, unreferenced fixture in the disposable database.
async function checkDeleted(db, read, call) {
  const id = crypto.randomUUID()
  await db.prepare(`insert into projects
    (id, slug, name, website_url, normalized_url, tagline, description, category, stage, published_at, created_at, updated_at)
    values (?, 'removed', 'Removed example', 'https://removed.example', 'https://removed.example/', 'Temporary', 'Transient listing',
    'Design', 'Building', unixepoch(), unixepoch(), unixepoch())`).bind(id).run()
  const current = await listing(read, call, 'project', 'removed', 'unclaimed', [])
  assert.equal(current.dto.id, id)
  await db.prepare("delete from projects where id=? and slug='removed'").bind(id).run()
  const html = await read('/product/removed', 404)
  assert.doesNotMatch(html, linkedData)
  assert.doesNotMatch(html, /Removed example|Transient listing/)
  assert.match(html, /name="robots" content="noindex/)
  await read('/api/projects/removed', 404)
  await read('/api/v1/projects/slug:removed', 404)
  assert.doesNotMatch(await read('/sitemap.xml'), /product\/removed/)
  assert.equal((await call('search_projects', { url: 'https://removed.example' })).data.items.length, 0)
}

async function notify(mf, id, email, status = 200, origin) {
  const local = (await mf.ready).origin
  const response = await fetch(local + '/api/submission-result/' + id + '/email', {
    method: 'POST', redirect: 'manual', headers: { origin: origin ?? local, 'content-type': 'application/json' },
    body: JSON.stringify({ email, confirmed: true }),
  })
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const text = await response.text()
  checkPrivacy(text)
  const result = JSON.parse(text)
  assert.equal(result.success, status === 200)
  return result
}

async function confirmRecipient(mf, db, invitations, recipient, result) {
  const find = () => invitations.filter(message => message.to === recipient)
  for (let i = 0; i < 80 && !find().length; i++) await wait(150)
  assert.equal(find().length, 1, 'one invitation per recipient')
  const message = find()[0]
  const prefix = site + '/api/submission-result/consent'
  assert.equal(message.subject, 'Confirm a one-time publication alert')
  assert.ok(!Object.hasOwn(message, 'text'))
  checkEmailLogo(message.html)
  const links = [...message.html.matchAll(/href="([^"]+)"/g)].map(match => match[1])
  assert.equal(links.length, 3)
  const [link, status, decline] = links
  assert.ok(link.startsWith(prefix + '#'))
  assert.equal(status, site + '/submission-result/' + result)
  assert.ok(decline.startsWith(prefix + '?action=decline#'))
  const [id, token] = new URL(link).hash.slice(1).split('.')
  const scanned = await mf.dispatchFetch(prefix)
  assert.equal(scanned.status, 200)
  assert.match(scanned.headers.get('cache-control'), /no-store/)
  assert.match(scanned.headers.get('x-robots-tag'), /noindex/)
  assert.equal(scanned.headers.get('referrer-policy'), 'no-referrer')
  assert.doesNotMatch(await scanned.text(), /_nuxt|clerk|analytics|script src/i)
  const verified = () => db.prepare('select verified_id from submission_notifications where id=?').bind(result).first('verified_id')
  assert.equal(await verified(), null)
  const post = () => mf.dispatchFetch(prefix, { method: 'POST', headers: { origin: site, 'content-type': 'application/json' },
    body: JSON.stringify({ id, token, action: 'confirm' }) })
  assert.equal((await post()).status, 200)
  assert.equal(await verified(), id)
  assert.equal((await post()).status, 404)
}

async function checkDelivery(db, mail, count) {
  const delivered = () => db.prepare("select count(*) n from submission_notifications where state='sent'").first()
  for (let i = 0; i < 60 && (await delivered()).n < count; i++) await wait(200)
  assert.equal((await delivered()).n, count)
  assert.equal(mail.length, count)
}

function checkMessage(mail, path, recipient, title) {
  const messages = mail.filter(m => m.html.includes('href="' + site + path + '"'))
  assert.equal(messages.length, 1, 'One notification expected for ' + path)
  const [message] = messages
  assert.ok(message.to === recipient, 'Incorrect recipient for ' + path)
  assert.ok(message.from === 'notices@building.example')
  assert.ok(!Object.hasOwn(message, 'text'))
  assert.ok(message.html.includes(title))
  assert.equal(message.subject, 'Your ' + (path.startsWith('/builder/') ? 'builder profile' : 'project') + ' is now live on building.pub')
  if (path === '/product/second') {
    assert.match(message.html, /public business contact/)
    assert.doesNotMatch(message.html, /You requested/)
  } else {
    assert.match(message.html, /You requested a one-time notification/)
  }
  const content = message.subject + ' ' + message.html
  checkPrivacy(content)
  assert.doesNotMatch(content, /Private draft|Private proof|submission-result|reviewNote|utm_/i)
  checkEmailLogo(message.html)
  assert.deepEqual(content.match(/https?:\/\/[^\s"]+/g), [emailLogo, site + path])
}

export async function checkResult(mf, id, state) {
  const url = site + '/submission-result/' + id
  const response = await mf.dispatchFetch(url, { redirect: 'manual' })
  const body = await response.text()
  checkPrivacy(body)
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.match(response.headers.get('x-robots-tag'), /noindex/)
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.doesNotMatch(body, linkedData)
  assert.doesNotMatch(body, /Private draft|Private applicant|Private proof|Fixture|fixture\.example|one\.example|codeHash|reviewNote/)
  if (state.startsWith('/')) {
    assert.ok([302, 303].includes(response.status), state + ' status=' + response.status)
    const location = response.headers.get('location')
    assert.equal(new URL(location, site).href, site + state)
    const target = await mf.dispatchFetch(site + state, { redirect: 'manual' })
    assert.equal(target.status, 200)
    assert.match(await target.text(), /name="robots" content="index, follow"/)
    const spoof = await mf.dispatchFetch(url + '?returnUrl=https://other.example', { redirect: 'manual' })
    assert.equal(spoof.status, response.status)
    assert.equal(spoof.headers.get('location'), location)
    console.log('Local result', response.status, state, '→', target.status)
    return
  }
  assert.equal(response.status, state === 'missing' ? 404 : 200)
  assert.equal(response.headers.get('location'), null)
  assert.match(body, { waiting: /Waiting for review/, unavailable: /Not published/, missing: /Submission not found/ }[state])
  assert.match(body, /name="robots" content="noindex/)
  assert.doesNotMatch(body, /\/product\/first|\/builder\/fixture/)
  if (state !== 'waiting') assert.doesNotMatch(body, /Copy Prompt|type="email"/i)
  return body
}

export async function checkPublication(mf, db, call, { builder, first, second, declined, mail, invitations, bindings }) {
  const queue = await mf.getQueueProducer('INTAKE_QUEUE')
  const admin = await reviewHandlers(db, { ...bindings, INTAKE_QUEUE: queue, PUBLICATION_EMAIL: { send: assert.fail } })
  const read = async (path, status = 200, origin = site) => {
    const response = await mf.dispatchFetch(origin + path, { redirect: 'manual' })
    const body = await response.text()
    checkPrivacy(body)
    assert.equal(response.status, status, path + ' status=' + response.status + ' ' + body.slice(0, 100))
    if (path === '/sitemap.xml') assert.match(response.headers.get('content-type'), /application\/xml/)
    if (path === '/llms.txt') assert.match(response.headers.get('content-type'), /text\/plain/)
    if (path === '/llms.txt' || origin !== site) assert.match(response.headers.get('x-robots-tag'), /noindex/)
    return body
  }
  const xml = () => read('/sitemap.xml')
  const checkFirst = (claimed = 'claimed', links = ['fixture']) => listing(read, call, 'project', 'first', claimed, links)
  const checkProfile = (...projects) => listing(read, call, 'builder', 'fixture', 'unclaimed', projects)
  const checkNoProfile = async () => {
    const html = await read('/builder/fixture', 404)
    assert.doesNotMatch(html, linkedData)
    assert.match(html, /name="robots" content="noindex/)
    assert.doesNotMatch(html, /Reviewed title|Unique fixture|href="\/product\/first"|Public studio notes|studio\.example/)
    await read('/api/builders/fixture', 404)
    await read('/api/v1/builders/slug:fixture', 404)
    assert.doesNotMatch(await xml(), /builder\/fixture/)
    assert.equal((await call('search_builders', { slug: 'fixture' })).data.items.length, 0)
  }
  const checkMissing = async () => {
    for (const path of ['/product/first', '/products/first', '/tools/first', '/api/projects/first', '/api/v1/projects/slug:first']) {
      const content = await read(path, 404)
      assert.doesNotMatch(content, linkedData)
      assert.doesNotMatch(content, /Reviewed title|Unique fixture|original cover|Private proof/)
      if (!path.startsWith('/api/')) assert.match(content, /name="robots" content="noindex/)
    }
    assert.doesNotMatch(await xml(), /product\/first/)
    assert.doesNotMatch(await read('/api/discover?seed=seo'), /product\/first/)
    assert.doesNotMatch(await read('/api/projects'), /Reviewed title/)
    assert.equal((await call('search_projects', { url: 'https://one.example' })).data.items.length, 0)
  }
  // Nine independent reads of the same Worker. Advance only the synthetic
  // read window between editorial events, never change production quotas.
  const stage = async (name, expected, count, claimed = false) => {
    await db.prepare("update submission_rate_limits set window_started_at=unixepoch()-61 where bucket_key like 'v1:%'").run()
    const visible = !!expected
    const [directory, builders, discover, sitemap] = await Promise.all([
      read('/directory'), read('/builders'), read('/api/discover?seed=review'), xml(),
    ])
    const items = JSON.parse(discover).data.projects
    const firstItem = items.find(row => row.slug === 'first')
    assert.equal(firstItem?.name, expected)
    assert.equal(firstItem?.builder?.slug, count ? 'fixture' : undefined)
    assert.equal(visibleBody(directory).includes('href="/product/first"'), visible)
    assert.equal(visibleBody(builders).includes('href="/builder/fixture"'), count > 0)
    assert.equal(sitemap.includes('<loc>' + site + '/product/first</loc>'), visible)
    assert.equal(sitemap.includes('<loc>' + site + '/builder/fixture</loc>'), count > 0)
    const closed = name === 'withdrawn' ? 'unavailable' : 'waiting'
    await checkResult(mf, first, visible ? '/product/first' : closed)
    await checkResult(mf, builder, count ? '/builder/fixture' : closed)
    if (visible) {
      const current = await checkFirst(claimed ? 'claimed' : 'unclaimed', count ? ['fixture'] : [])
      assert.equal(current.dto.name, expected)
    } else await checkMissing()
    if (count) await checkProfile(...(count === 2 ? ['first', 'second'] : ['first']))
    else await checkNoProfile()
    console.log('Publication stage verified', name)
  }
  await admin('stats', {}, '', false)
  await admin('change', {}, '', false)
  await admin('project', {}, first, false)
  await admin('detail', {}, first, false)
  await admin('manage', {}, '', false)
  await admin('claim', {}, '', false)
  await admin('builder', { action: 'approve' }, builder, false)
  await checkResult(mf, 'not-an-id', 'missing')
  await checkResult(mf, crypto.randomUUID(), 'missing')
  for (const id of [second, builder, declined]) await checkResult(mf, id, 'waiting')
  const waiting = await checkResult(mf, first, 'waiting')
  assert.match(waiting, /Copy Prompt/i)
  assert.match(waiting, /type="email"/)
  const reply = await notify(mf, first, 'qa-active@example.org')
  assert.deepEqual(await notify(mf, first, 'qa-other@example.org'), reply)
  await notify(mf, builder, 'qa-builder@example.org')
  await notify(mf, second, 'qa-other@example.org', 403, 'https://other.example')
  await notify(mf, second, 'qa-other@example.org\r\nBcc: bad', 400)
  await notify(mf, 'invalid-id', 'qa-other@example.org', 400)
  assert.equal((await db.prepare("select count(*) n from submission_notifications where state='waiting'").first()).n, 3)
  await checkResult(mf, first, 'waiting')
  await checkResult(mf, builder, 'waiting')
  for (let i = 0; i < 80 && invitations.length < 3; i++) await wait(150)
  assert.equal(invitations.length, 3)
  await confirmRecipient(mf, db, invitations, 'qa-active@example.org', first)
  await confirmRecipient(mf, db, invitations, 'qa-builder@example.org', builder)
  assert.equal(mail.length, 0)
  await admin('builder', { action: 'reject', reviewNote: 'Private proof' }, declined)
  await checkResult(mf, declined, 'unavailable')
  await stage('pending', undefined, 0)
  const person = await admin('builder', {
    action: 'approve', reviewNote: 'Private proof',
    profile: { name: 'Fixture', slug: 'fixture', type: 'Team', headline: 'Design team', bio: 'Public studio notes', websiteUrl: 'https://studio.example' },
  }, builder)
  await checkNoProfile()
  assert.doesNotMatch(await checkResult(mf, builder, 'waiting'), /type="email"/)
  assert.equal(mail.length, 0)
  const publish = async (id, slug, websiteUrl) => {
    const { contactCandidate } = await admin('detail', {}, id)
    assert.ok(contactCandidate?.email === 'qa-official@' + new URL(websiteUrl).hostname)
    assert.ok(contactCandidate.contactSourceUrl === websiteUrl + '/contact')
    return admin('project', {
      name: 'Unique fixture ' + slug, slug, websiteUrl, tagline: 'Useful tools', description: 'Visible work',
      category: 'Design', stage: 'Building', reviewNote: 'Private proof', confirmedContact: contactCandidate,
    }, id)
  }
  const a = (await publish(first, 'first', 'https://one.example')).projectId
  const b = (await publish(second, 'second', 'https://two.example')).projectId
  await checkResult(mf, first, '/product/first')
  await checkResult(mf, second, '/product/second')
  await checkResult(mf, builder, 'waiting')
  assert.equal(mail.filter(m => m.html.includes('/product/second')).length, 0)
  await confirmRecipient(mf, db, invitations, 'qa-official@two.example', second)
  await checkDelivery(db, mail, 2)
  checkMessage(mail, '/product/first', 'qa-active@example.org', 'Unique fixture first')
  checkMessage(mail, '/product/second', 'qa-official@two.example', 'Unique fixture second')
  const originalName = 'Unique fixture first'
  await stage('published', originalName, 0)
  const target = { target: a, kind: 'project', confirmed: true }
  const unsigned = await checkFirst('unclaimed', [])
  assert.equal(unsigned.dto.name, 'Unique fixture first')
  assert.equal(unsigned.dto.description, 'Visible work')
  assert.equal(unsigned.dto.websiteUrl, 'https://one.example')
  const credit = (projectId, action = 'verify') => admin('credit', { projectId, builderId: person.builderId, action, evidence: 'Private proof' })
  await credit(a)
  await checkResult(mf, builder, '/builder/fixture')
  await checkDelivery(db, mail, 3)
  checkMessage(mail, '/builder/fixture', 'qa-builder@example.org', 'Fixture')
  assert.equal((await db.prepare(`select count(*) n from submission_notifications
    where email is not null or project_contact_email is not null or contact_source_url is not null`).first()).n, 0)
  await credit(b)
  await stage('credited', originalName, 2)
  const credited = await checkFirst('unclaimed', ['fixture'])
  const creditedBuilder = await checkProfile('first', 'second')
  await db.prepare(`insert into users(id,clerk_user_id,role,primary_email,created_at,updated_at,last_seen_at)
    values ('qa-member','qa-clerk-member','user','qa-member@example.org',1,1,1)`).run()
  const request = await admin('manage', {
    ...target, action: 'claim', adultTermsAccepted: true, sourceUrl: 'https://one.example/control', evidence: 'Private proof of control',
  })
  await admin('claim', { action: 'approve', id: request.id, revision: 0, confirmed: true, note: 'Private proof' })
  await stage('claimed', originalName, 2, true)
  const claimed = await checkFirst('claimed', ['fixture'])
  assert.match(visibleBody(claimed.html), /Claimed Project/)
  assert.deepEqual(claimed.graph, credited.graph, 'Management cannot confer authorship')
  const before = await checkFirst()
  const published = before.html
  const head = published.split('</head>')[0]
  for (const pattern of [/<title>/g, /name="description"/g, /rel="canonical"/g, /name="robots"/g,
    /property="og:(title|url|description|image)"/g, /name="twitter:(title|description|image)"/g]) {
    const count = head.match(pattern)?.length
    assert.equal(count, pattern.source.includes('og:') ? 4 : pattern.source.includes('twitter:') ? 3 : 1, String(pattern))
  }
  assert.match(head, /Unique fixture first — Useful tools/)
  assert.match(head, /name="robots" content="index, follow"/)
  assert.match(published, /href="\/builder\/fixture"/)
  assert.doesNotMatch(published, /Private proof|fixture\.example|codeHash|reviewNote/)
  const profile = (await checkProfile('first', 'second')).html
  assert.match(profile, /Fixture — Builder on building.pub/)
  assert.equal((await call('search_projects', { url: 'https://one.example' })).data.items[0].slug, 'first')
  assert.equal((await call('search_builders', { slug: 'fixture' })).data.items[0].slug, 'fixture')
  for (const path of ['/tools/first', '/products/first']) {
    const res = await mf.dispatchFetch(site + path, { redirect: 'manual' })
    assert.equal(res.status, 301)
    assert.equal(new URL(res.headers.get('location'), site).pathname, '/product/first')
  }
  const home = await read('/')
  assert.match(home, /href="\/product\/first"/)
  assert.ok(graphFrom(home).some(node => node['@type'] === 'WebSite' && node.url === site + '/'))
  assert.match(await read('/discover'), /href="\/product\/first"/)
  for (const [path, href] of [['/directory', '/product/first'], ['/builders', '/builder/fixture']]) {
    const html = await read(path)
    assert.ok(visibleBody(html).includes('href="' + href + '"'))
    const list = graphFrom(html).find(node => node['@type'] === 'ItemList')
    assert.ok(list?.itemListElement.some(entry => entry.url === site + href))
  }
  const initial = await xml()
  assert.match(initial, /builder\/fixture<\/loc>/)
  assert.match(initial, /\/mcp<\/loc>/)
  assert.equal(initial.match(/product\/first/g)?.length, 1)
  assert.doesNotMatch(initial, /admin|submissions|submission-result|discover|\?q=/)
  for (const path of ['/api/discover?seed=seo', '/directory', '/builders']) {
    assert.doesNotMatch(await read(path), /submission-result|Private proof|Private draft|Private applicant/)
  }
  const robots = await read('/robots.txt')
  assert.match(robots, /Sitemap: https:\/\/building.pub\/sitemap.xml/)
  assert.match(robots, /Allow: \/llms\.txt\$/)
  assert.match(robots, /Allow: \/mcp\$/)
  assert.match(robots, /User-agent: GPTBot[^]*Disallow: \//)
  const preview = 'https://preview.example'
  await checkDiscovery(read, preview)
  assert.doesNotMatch(await read('/sitemap.xml', 200, preview), /<loc>/)
  assert.doesNotMatch(await read('/robots.txt', 200, preview), /Allow:/)
  for (const path of ['/product/first', '/builder/fixture', '/mcp']) {
    const html = await read(path, 200, preview)
    assert.match(html, /name="robots" content="noindex/)
    assert.doesNotMatch(html, linkedData)
  }
  for (const path of ['/discover', '/directory?q=filtered', '/directory?category=design', '/submissions', '/login']) {
    const html = await read(path)
    assert.match(html, /name="robots" content="noindex/)
    assert.doesNotMatch(html, linkedData)
  }
  const utm = (await read('/product/first?utm_source=safe')).split('</head>')[0]
  assert.match(utm, /rel="canonical" href="https:\/\/building.pub\/product\/first"/)
  assert.doesNotMatch(utm, /utm_source/)
  const propose = (action, args) => admin('change', { ...target, action, ...args })
  const approve = row => propose('approve', { id: row.id })
  const patch = { name: 'Reviewed title', summary: 'Updated summary', description: 'Reviewed text </script><script>unsafe()</script>' }
  const change = await admin('manage', { ...target, action: 'edit', ...patch })
  await stage('edit-pending', originalName, 2, true)
  const pending = await checkFirst()
  assert.doesNotMatch(pending.html, /Reviewed title|Updated summary|Reviewed text/)
  assert.deepEqual(pending.dto, before.dto)
  assert.deepEqual(pending.graph, before.graph)
  assert.equal(await xml(), initial)
  await wait(1100)
  await approve(change)
  await stage('edited', patch.name, 2, true)
  const edited = await checkFirst()
  const revised = edited.html
  assert.equal(edited.dto.name, patch.name)
  assert.equal(edited.dto.tagline, patch.summary)
  assert.equal(edited.dto.description, patch.description)
  assert.ok(Date.parse(edited.dto.updatedAt) > Date.parse(before.dto.updatedAt))
  assert.match(revised, /Reviewed title — Updated summary/)
  assert.doesNotMatch(revised.split('</head>')[0], /unsafe\(\)/)
  assert.doesNotMatch(revised, /<script>unsafe/)
  const after = await xml()
  assert.notEqual(after, initial)
  assert.equal(await xml(), after)
  console.log('SSR evidence', head.match(/<title>[^<]+/)[0], revised.match(/<title>[^<]+/)[0],
    initial.match(/<url><loc>[^<]+product\/first.*<\/url>/)[0], after.match(/<url><loc>[^<]+product\/first.*<\/url>/)[0])
  await credit(b, 'unlink')
  await stage('unlinked', patch.name, 1, true)
  const remaining = await checkProfile('first')
  assert.doesNotMatch(remaining.html, /href="\/product\/second"|Unique fixture second/)
  assert.equal(remaining.dto.projects[0].name, patch.name)
  await listing(read, call, 'project', 'second', 'unclaimed', [])
  await approve(await admin('manage', { ...target, action: 'withdraw' }))
  await stage('withdrawn', undefined, 0)
  await checkResult(mf, first, 'unavailable')
  await checkResult(mf, builder, 'unavailable')
  await checkNoProfile()
  assert.doesNotMatch(await read('/directory'), /Reviewed title/)
  assert.doesNotMatch(await read('/'), /Reviewed title/)
  assert.doesNotMatch(await read('/builders'), /href="\/builder\/fixture"/)
  await approve(await propose('restore'))
  await checkResult(mf, first, '/product/first')
  await checkResult(mf, builder, '/builder/fixture')
  await stage('restored', patch.name, 1, true)
  const restored = await checkFirst()
  assert.equal(restored.dto.name, patch.name)
  assert.equal(restored.dto.id, a)
  assert.equal(restored.dto.publishedAt, unsigned.dto.publishedAt)
  assert.equal((await checkProfile('first')).dto.publishedAt, creditedBuilder.dto.publishedAt)
  await credit(b)
  await checkDeleted(db, read, call)
  // Wait past the configured one-second local queue delay after restore and re-verification.
  await wait(1500)
  await checkDelivery(db, mail, 3)
  console.log('Local email capture: active project, confirmed official project, verified builder. No resend on restore.')
  assert.equal((await admin('stats', {})).projects, 2)
  assert.deepEqual((await db.prepare('pragma foreign_key_check').all()).results, [])
  console.log('Same Worker HTML, JSON-LD, sitemap, API and MCP verified across claim, credits, edit, unlink, withdrawal, restoration and fixture deletion')
}
