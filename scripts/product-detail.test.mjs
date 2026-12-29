import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createRenderer, createSSRApp, defineComponent, h, nextTick, reactive, ref, shallowRef, Suspense } from 'vue'
import { renderToString } from 'vue/server-renderer'

// Run the real page, state recipe and metadata composable. Only Nuxt's request
// boundary, Nuxt UI primitives and the browser host are replaced.
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
const nuxt = moduleUrl(`
  const scope = () => globalThis.__productDetailTest;
  export const definePageMeta = () => {};
  export const useSiteChrome = () => scope().chrome;
  export const useState = () => ({ value: true });
  export const useRoute = () => scope().route;
  export const useRequestEvent = () => scope().event;
  export const setResponseStatus = (event, code) => { event.node.res.statusCode = code };
  export const useFetch = async (endpoint, options) => {
    scope().endpoint = endpoint; scope().fetchOptions = options;
    return scope().request;
  };
  export const useSeoMeta = meta => { scope().meta = meta };
  export const useHead = head => { scope().head = head };
`)
function imports(source) {
  return source
    .replace(/from ["'](vue(?:\/server-renderer)?)["']/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`)
    .replace(/from ["']#imports["']/g, `from ${JSON.stringify(nuxt)}`)
    .replace(/from ["']~~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../${path}.ts`, import.meta.url).href)}`)
    .replace(/from ["']~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../app/${path}.ts`, import.meta.url).href)}`)
}
const metaModule = moduleUrl(imports(stripTypeScriptTypes(readFileSync(new URL('../app/composables/usePageMeta.ts', import.meta.url), 'utf8'), { mode: 'transform' })))
async function load(file, ssr, dev = true) {
  const filename = fileURLToPath(new URL(`../app/${file}.vue`, import.meta.url))
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const compiled = compileScript(descriptor, {
    id: file, inlineTemplate: true, templateOptions: { ssr },
    fs: { fileExists: existsSync, readFile: path => readFileSync(path, 'utf8') },
  })
  const source = stripTypeScriptTypes(compiled.content, { mode: 'transform' })
    .replace(/from ["']~\/composables\/usePageMeta["']/g, `from ${JSON.stringify(metaModule)}`)
    .replaceAll('import.meta.server', String(ssr))
    .replaceAll('import.meta.dev', String(dev))
  return (await import(moduleUrl('const usePublicGraph = () => {};\n' + imports(source)))).default
}
const Page = await load('pages/product/[slug]', false)
const PageSSR = await load('pages/product/[slug]', true)
const PageProduction = await load('pages/product/[slug]', true, false)
const BuilderSSR = await load('pages/builder/[slug]', true)
const BuildersSSR = await load('pages/builders/index', true)
const SearchDialog = await load('components/site/SearchDialog', false)
const State = await load('components/ui/AsyncState', false)

const project = {
  id: 'real-project-id', slug: 'webify-tools', name: 'Webify & <Tools>', websiteUrl: 'https://webify.tools/app',
  tagline: 'Real project tagline', description: 'First real paragraph.\n\n<script>untrusted()</script>',
  logoUrl: 'https://webify.tools/logo.png', previewImageUrl: 'https://webify.tools/preview.png',
  category: 'Developer Tools', kind: 'Web App', stage: 'Launched', isOpenSource: true,
  updatedAt: '2026-11-09T00:00:00.000Z',
  publishedAt: '2026-11-08T00:00:00.000Z',
  claimStatus: 'unclaimed',
  builders: [{ id: 'builder-id', slug: 'real-builder', name: 'Real Builder', avatarUrl: null }],
}
function scope({ item = project, slug = item?.slug ?? 'unknown-project', status = 'success', error = null } = {}) {
  const context = {
    route: reactive({ params: { slug }, path: `/product/${slug}`, query: { ref: 'test' }, hash: '#about' }),
    event: { node: { res: { statusCode: 200 } } }, retries: 0,
    request: { data: shallowRef(item ? { success: true, data: item } : null), status: ref(status), error: shallowRef(error) },
  }
  context.request.refresh = async () => {
    context.retries++
    context.request.data.value = { success: true, data: project }
    context.request.status.value = 'success'
    context.request.error.value = null
  }
  globalThis.__productDetailTest = context
  return context
}
function primitives(app) {
  app.component('UiAsyncState', State)
  app.component('NuxtLink', defineComponent({ props: ['to'], setup: (props, { attrs, slots }) => () => h('a', { ...attrs, href: props.to }, slots.default?.()) }))
  app.component('UCard', defineComponent({ props: ['ui'], setup: (_, { slots }) => () => h('section', slots.default?.()) }))
  app.component('UBadge', defineComponent({ props: ['color', 'variant'], setup: (_, { slots }) => () => h('span', slots.default?.()) }))
  app.component('UIcon', defineComponent({ props: ['name'], setup: () => () => h('span', { 'aria-hidden': 'true' }) }))
  app.component('USkeleton', defineComponent({ setup: () => () => h('span', 'skeleton') }))
  app.component('UAvatar', defineComponent({ props: ['src', 'alt', 'icon', 'ui'], setup: props => () => props.src ? h('img', { src: props.src, alt: props.alt }) : h('span', props.alt?.slice(0, 1)) }))
  app.component('UButton', defineComponent({ props: { to: null, disabled: Boolean, loading: Boolean, type: String, icon: String, color: String, variant: String, external: Boolean, square: Boolean }, setup: (props, { attrs, slots }) => () => h(props.to ? 'a' : 'button', { ...attrs, href: props.to, disabled: props.disabled || props.loading, type: props.type, 'data-icon': props.icon }, slots.default?.()) }))
  app.component('UAlert', defineComponent({ props: ['title', 'description', 'color', 'variant'], setup: (props, { slots }) => () => h('div', [props.title, props.description, slots.actions?.()]) }))
  app.component('UEmpty', defineComponent({ props: ['title', 'description'], setup: props => () => h('div', [props.title, props.description]) }))
  return app
}
async function render({ component = PageSSR, ...options } = {}) {
  const context = scope(options)
  const html = await renderToString(primitives(createSSRApp(component)))
  return { context, html }
}

const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
const renderer = createRenderer({
  createElement: type => type === 'input' ? { ...node(type), addEventListener() {}, focus() {} } : node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
  setText: (target, text) => { target.text = text },
  setElementText: (target, text) => { target.text = text; target.children = [] },
  patchProp: (target, key, _old, value) => { target.props[key] = value },
  parentNode: target => target.parent,
  nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
  insert(target, parent, anchor = null) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
    target.parent = parent
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, target)
  },
  remove(target) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
    target.parent = null
  },
})
const flush = async () => { await nextTick(); await new Promise(resolve => setImmediate(resolve)); await nextTick() }
let activeApp
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const originalScope = globalThis.__productDetailTest
afterEach(() => {
  activeApp?.unmount()
  activeApp = undefined
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
  else delete globalThis.navigator
  if (originalScope === undefined) delete globalThis.__productDetailTest
  else globalThis.__productDetailTest = originalScope
})
function browser(value) { Object.defineProperty(globalThis, 'navigator', { configurable: true, value }) }
async function mount(options) {
  const context = scope(options)
  const root = node('root')
  activeApp = primitives(renderer.createApp({ render: () => h(Suspense, null, { default: () => h(Page) }) }))
  activeApp.mount(root)
  await flush()
  return { context, root }
}
function find(root, predicate) {
  if (predicate(root)) return root
  for (const child of root.children) { const found = find(child, predicate); if (found) return found }
}
const textOf = root => root.type === '#comment' ? '' : root.text + root.children.map(textOf).join('')
const value = input => typeof input === 'function' ? input() : input
const shareButton = root => find(root, item => item.props['aria-label'] === 'Share project')

test('a sample slug cannot bypass a missing project or API failure', async () => {
  for (const statusCode of [404, 500]) {
    const { html, context } = await render({ slug: 'harbor-desk', item: null, status: 'error', error: { statusCode } })
    assert.equal(context.event.node.res.statusCode, statusCode)
    assert.equal(value(context.meta.robots), 'noindex, nofollow')
    assert.doesNotMatch(html, /Harbor Desk|A quiet writing desk|Visit Website|Meet the Builder/)
  }
})

test('a published project wins over a curated entry with the same slug', async () => {
  const { html } = await render({ item: { ...project, slug: 'harbor-desk' } })
  assert.match(html, /Real project tagline/)
  assert.match(html, /Visit Website/)
  assert.doesNotMatch(html, /Harbor Desk|A quiet writing desk/)
})

test('SSR renders real product content and metadata, escaped paragraphs and working destinations', async () => {
  const { context, html } = await render({ item: { ...project, builders: [] } })
  for (const label of ['About This Project', 'Unclaimed Project', 'No public Builder yet', 'Claim This Project', 'Project Details', 'Open Source', 'Not specified', 'Not listed', '8 Nov 2026']) assert.ok(html.includes(label), label)
  assert.match(html, /Webify &amp; &lt;Tools&gt;/)
  assert.match(html, /&lt;script&gt;untrusted\(\)&lt;\/script&gt;/)
  assert.match(html, /href="https:\/\/webify.tools\/app"[^>]*target="_blank"|target="_blank"[^>]*href="https:\/\/webify.tools\/app"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /href="\/directory"/)
  assert.doesNotMatch(html, /<script>|HyperGrep|Elena Rostova|\bClaimed\b|MIT License|SIMD|Real Builder|real-builder|Meet the Builder|Browse Builders|Not listed yet|href="\/builders/)
  assert.equal(value(context.meta.title), 'Webify & — Real project tagline · building.pub')
  assert.equal(value(context.meta.description), 'First real paragraph.')
  assert.equal(value(context.meta.ogImage), project.previewImageUrl)
  assert.equal(value(context.meta.twitterCard), 'summary_large_image')
  assert.equal(value(context.meta.robots), 'noindex')
  context.route.query = {}
  assert.equal(value(context.meta.robots), 'index, follow')
  assert.equal(context.head().link[0].href, 'https://building.pub/product/webify-tools')
})

test('missing data stays explicit and unknown or unavailable products retain safe content states and HTTP status', async () => {
  const minimal = { ...project, tagline: null, description: null, logoUrl: null, previewImageUrl: null, builders: [], kind: null, isOpenSource: false }
  const empty = await render({ item: minimal })
  for (const label of ['No preview image available', 'A project description hasn’t been added yet.', 'Unclaimed Project']) assert.ok(empty.html.includes(label), label)
  assert.doesNotMatch(empty.html, /Open Source|Real Builder|<img/)
  for (const statusCode of [404, 503]) {
    const result = await render({ status: 'error', error: { statusCode, message: 'private SQL must stay hidden' } })
    assert.equal(result.context.event.node.res.statusCode, statusCode)
    assert.equal(value(result.context.meta.robots), 'noindex, nofollow')
    assert.match(result.html, statusCode === 404 ? /Project not found/ : /Couldn’t load this project/)
    assert.doesNotMatch(result.html, /Visit Website|Real Builder|private SQL/)
  }
})

test('verified attribution is visible without ownership, regardless of stage', async () => {
  for (const stage of ['Building', 'Launched', 'Experiment']) {
    const { html } = await render({ item: { ...project, stage } })
    assert.match(html, /Unclaimed Project/)
    assert.match(html, /href="\/manage\/project\/webify-tools"/)
    assert.match(html, /Meet the Builder/)
    assert.match(html, /href="\/builder\/real-builder"/)
    assert.doesNotMatch(html, /No public Builder|\bClaimed\b/)
  }
})

test('a project without attribution links directly to its own claim form', async () => {
  const { root } = await mount({ item: { ...project, builders: [] } })
  const claimButton = find(root, item => item.type === 'a' && textOf(item).includes('Claim This Project'))
  assert.ok(claimButton)
  assert.equal(claimButton.props.href, '/manage/project/webify-tools')
  assert.doesNotMatch(textOf(root), /Coming soon/)
})

test('explicit claimed state renders only valid linked builder data and each profile destination', async () => {
  const item = { ...project, claimStatus: 'claimed', builders: [{ ...project.builders[0], avatarUrl: 'https://example.com/actual-avatar.png' }] }
  const { html } = await render({ item })
  for (const label of ['Meet the Builder', 'Claimed Project', 'Real Builder', '@real-builder', 'View Builder Profile']) assert.ok(html.includes(label), label)
  assert.match(html, /src="https:\/\/example.com\/actual-avatar.png"/)
  assert.match(html, /href="\/builder\/real-builder"/)
  assert.doesNotMatch(html, /Unclaimed|Browse Builders|Not listed yet|Claim This Project|Elena Rostova|Systems Engineer|VectorFlow|https:\/\/(?:github\.com|x\.com)|Active builder/)
  const multiple = await render({ item: { ...item, builders: [...item.builders, { id: 'second-id', slug: 'second-builder', name: 'Second Builder', avatarUrl: null }] } })
  assert.match(multiple.html, /Second Builder/)
  assert.match(multiple.html, /href="\/builder\/second-builder"/)
  assert.equal(multiple.html.match(/View Builder Profile/g)?.length, 2)
})

test('ownership does not require attribution and invalid identities stay hidden', async (t) => {
  const warnings = []
  t.mock.method(console, 'warn', (...args) => warnings.push(args))
  for (const builders of [[], [{ ...project.builders[0], name: ' ' }], [{ ...project.builders[0], slug: '../unsafe' }], [{ ...project.builders[0], id: '' }]]) {
    const { html } = await render({ item: { ...project, claimStatus: 'claimed', builders } })
    assert.match(html, /Claimed Project/)
    assert.match(html, /Manage or dispute this project/)
    assert.match(html, /No public Builder yet/)
    assert.doesNotMatch(html, /Meet the Builder|Unclaimed|Real Builder|View Builder Profile/)
  }
  assert.equal(warnings.length, 3)
  for (const [, detail] of warnings) {
    assert.equal(detail.projectId, project.id)
    assert.equal(detail.projectSlug, project.slug)
    assert.equal(detail.validBuilderCount, 0)
  }
  const partiallyValid = await render({ item: { ...project, claimStatus: 'claimed', builders: [...project.builders, { id: 'bad', name: 'Invalid Builder', slug: '../bad', avatarUrl: null }] } })
  assert.match(partiallyValid.html, /Meet the Builder/)
  assert.match(partiallyValid.html, /Real Builder/)
  assert.doesNotMatch(partiallyValid.html, /Invalid Builder|\.\.\/bad/)
  assert.equal(warnings.length, 4)
  await render({ component: PageProduction, item: { ...project, claimStatus: 'claimed', builders: [{ ...project.builders[0], id: '' }] } })
  assert.equal(warnings.length, 4)
})

test('retry restores content and metadata; loading and a changed slug hide stale content; failed preview falls back', async () => {
  const { root, context } = await mount({ status: 'error', error: { statusCode: 503 } })
  assert.match(textOf(root), /Couldn’t load this project/)
  await find(root, item => item.type === 'button' && textOf(item).includes('Try Again')).props.onClick()
  await flush()
  assert.equal(context.retries, 1)
  assert.match(textOf(root), /Real project tagline/)
  assert.equal(value(context.meta.title), 'Webify & — Real project tagline · building.pub')
  find(root, item => item.type === 'img' && item.props.alt === `${project.name} preview`).props.onError()
  await flush()
  assert.match(textOf(root), /No preview image available/)
  context.request.status.value = 'pending'
  context.route.params.slug = 'another-product'
  context.route.path = '/product/another-product'
  await flush()
  assert.doesNotMatch(textOf(root), /Real project tagline|Visit Website/)
  assert.equal(context.endpoint.value, '/api/projects/another-product')
  context.request.data.value = { success: true, data: { ...project, slug: 'another-product', name: 'Another Product', tagline: 'Another tagline', previewImageUrl: null } }
  context.request.status.value = 'success'
  await flush()
  assert.match(textOf(root), /Another Product/)
  assert.doesNotMatch(textOf(root), /Real project tagline/)
  assert.equal(value(context.meta.title), 'Another Product — Another tagline · building.pub')
  assert.equal(context.head().link[0].href, 'https://building.pub/product/another-product')
  assert.equal(value(context.meta.ogImage), 'https://building.pub/media/og-default.png')
})

test('clipboard sharing copies the canonical product URL and reports success', async () => {
  const copied = []
  browser({ clipboard: { writeText: async text => copied.push(text) } })
  const { root } = await mount()
  await shareButton(root).props.onClick()
  await flush()
  assert.deepEqual(copied, ['https://building.pub/product/webify-tools'])
  assert.match(textOf(root), /Project link copied\./)
  assert.equal(shareButton(root).props['data-icon'], 'i-lucide-check')
})

test('native sharing uses product data, ignores cancellation and displays a safe failure message', async () => {
  const shared = []
  let failure
  browser({ share: async data => { shared.push(data); if (failure) throw failure } })
  const { root } = await mount()
  await shareButton(root).props.onClick()
  await flush()
  assert.deepEqual(shared[0], { title: `${project.name} on building.pub`, text: project.tagline, url: 'https://building.pub/product/webify-tools' })
  assert.match(textOf(root), /Project shared\./)
  failure = new DOMException('User cancelled', 'AbortError')
  await shareButton(root).props.onClick()
  await flush()
  assert.doesNotMatch(textOf(root), /Couldn’t share/)
  failure = new Error('private browser details')
  await shareButton(root).props.onClick()
  await flush()
  assert.match(textOf(root), /Couldn’t share this project\. Please try again\./)
  assert.doesNotMatch(textOf(root), /private browser details/)
})

test('builder pages render only API profiles, project links, counts and canonical paths', async () => {
  const item = {
    ...project.builders[0], type: 'Team', headline: 'Public headline', updatedAt: project.updatedAt, publishedAt: project.publishedAt,
    websiteUrl: 'https://team.example/', githubUrl: null, xUrl: null, linkedinUrl: null,
    projectCount: 2, projects: [project, { ...project, slug: 'second', name: 'Second', previewImageUrl: null }],
  }
  const { html, context } = await render({ component: BuilderSSR, item })
  assert.equal(context.endpoint.value, '/api/builders/real-builder')
  assert.equal(context.head().link[0].href, 'https://building.pub/builder/real-builder')
  assert.match(html, /href="\/manage\/builder\/real-builder"/)
  assert.match(html, /Claim This Builder/)
  const claimed = await render({ component: BuilderSSR, item: { ...item, claimStatus: 'claimed' } })
  assert.match(claimed.html, /Manage or dispute this profile/)
  assert.doesNotMatch(claimed.html, /Claim This Builder/)
  assert.match(html, /2 Projects/)
  assert.match(html, /href="\/product\/webify-tools"/)
  assert.match(html, /href="\/product\/second"/)
  assert.match(html, /href="https:\/\/team.example\/"/)
  assert.doesNotMatch(html, /Active craft builder|Elena Rostova|HyperGrep/)
  const directory = await render({ component: BuildersSSR, item: { builders: [item], total: 1, projectCount: 2 } })
  assert.match(directory.html, /href="\/builder\/real-builder#projects"/)
  assert.match(directory.html, /2 projects/)
  assert.match(directory.html.replace(/<[^>]*>/g, ''), /Showing 1 of 1 builder\b/)
  assert.doesNotMatch(directory.html, /618|1,842|Active today/)
})

test('empty directory, loading and failed builder requests do not restore examples', async () => {
  const empty = await render({ component: BuildersSSR, item: { builders: [], total: 0, projectCount: 0 } })
  assert.match(empty.html, /No public builders yet/)
  for (const statusCode of [404, 503, 500]) {
    const { html, context } = await render({ component: BuilderSSR, slug: 'elena-rostova', item: null, status: 'error', error: { statusCode } })
    assert.equal(context.event.node.res.statusCode, statusCode)
    assert.equal(value(context.meta.robots), 'noindex, nofollow')
    assert.match(html, statusCode === 404 ? /Builder not found/ : /Couldn’t load this builder/)
    assert.doesNotMatch(html, /Elena Rostova|HyperGrep/)
  }
  const pending = await render({ component: BuilderSSR, item: null, status: 'pending' })
  assert.match(pending.html, /Loading builder/)
})

test('site search discards stale responses and never falls back to sample products', async (t) => {
  const context = scope()
  context.chrome = { searchOpen: ref(true), searchQuery: ref('old'), closeSearch() {} }
  const requests = []
  t.mock.method(globalThis, '$fetch', (url, options) => new Promise((resolve, reject) => {
    requests.push({ url, options, resolve, reject })
  }))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const root = node('root')
  activeApp = primitives(renderer.createApp(SearchDialog))
  activeApp.mount(root)
  t.mock.timers.tick(200)
  const input = find(root, element => element.type === 'input')
  input.value = 'webify'
  context.chrome.searchQuery.value = input.value
  await flush()
  t.mock.timers.tick(200)
  assert.equal(requests[0].options.signal.aborted, true)
  assert.equal(requests[1].url, '/api/projects')
  assert.equal(requests[1].options.query.q, 'webify')
  requests[1].resolve({ success: true, data: { projects: [project] } })
  await flush()
  requests[0].resolve({ success: true, data: { projects: [] } })
  await flush()
  assert.match(textOf(root), /Webify/)
  input.value = 'harbor-desk'
  context.chrome.searchQuery.value = input.value
  await flush()
  t.mock.timers.tick(200)
  requests[2].reject(new Error('private'))
  await flush()
  assert.match(textOf(root), /Couldn’t load projects/)
  assert.doesNotMatch(textOf(root), /Webify|Harbor Desk|private/)
})
