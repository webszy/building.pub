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
  return (await import(moduleUrl(imports(source)))).default
}
const Page = await load('pages/product/[slug]', false)
const PageSSR = await load('pages/product/[slug]', true)
const PageProduction = await load('pages/product/[slug]', true, false)
const State = await load('components/ui/AsyncState', false)

const project = {
  id: 'real-project-id', slug: 'webify-tools', name: 'Webify & <Tools>', websiteUrl: 'https://webify.tools/app',
  tagline: 'Real project tagline', description: 'First real paragraph.\n\n<script>untrusted()</script>',
  logoUrl: 'https://webify.tools/logo.png', previewImageUrl: 'https://webify.tools/preview.png',
  category: 'Developer Tools', kind: 'Web App', stage: 'Launched', isOpenSource: true,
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
  createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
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

test('curated entries use the product page without fabricated publication or ownership data', async () => {
  for (const statusCode of [404, 500]) {
    const { html, context } = await render({ slug: 'harbor-desk', item: null, status: 'error', error: { statusCode } })
    assert.equal(context.event.node.res.statusCode, 200)
    assert.equal(context.head().link[0].href, 'https://building.pub/product/harbor-desk')
    assert.match(html, /Harbor Desk/)
    assert.match(html, /Web Apps/)
    assert.match(html, /A quiet writing desk/)
    assert.doesNotMatch(html, /Visit Website|Official Website|Claim This Project|Unclaimed Project|Meet the Builder|No preview image|Project not found/)
  }
})

test('a published project wins over a curated entry with the same slug', async () => {
  const { html } = await render({ item: { ...project, slug: 'harbor-desk' } })
  assert.match(html, /Real project tagline/)
  assert.match(html, /Visit Website/)
  assert.doesNotMatch(html, /Harbor Desk|A quiet writing desk/)
})

test('SSR renders real product content and metadata, escaped paragraphs and working destinations', async () => {
  const { context, html } = await render()
  for (const label of ['About This Project', 'Unclaimed Project', 'No verified Builder yet', 'Claim This Project', 'Coming soon', 'Project Details', 'Open Source', 'Not specified', 'Not listed', '8 Nov 2026']) assert.ok(html.includes(label), label)
  assert.match(html, /Webify &amp; &lt;Tools&gt;/)
  assert.match(html, /&lt;script&gt;untrusted\(\)&lt;\/script&gt;/)
  assert.match(html, /href="https:\/\/webify.tools\/app"[^>]*target="_blank"|target="_blank"[^>]*href="https:\/\/webify.tools\/app"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /href="\/directory"/)
  assert.doesNotMatch(html, /<script>|HyperGrep|Elena Rostova|\bClaimed\b|MIT License|SIMD|Real Builder|real-builder|Meet the Builder|Browse Builders|Not listed yet|href="\/builders/)
  assert.equal(value(context.meta.title), `${project.name} · building.pub`)
  assert.equal(value(context.meta.description), project.tagline)
  assert.equal(value(context.meta.ogImage), project.previewImageUrl)
  assert.equal(value(context.meta.twitterCard), 'summary_large_image')
  assert.equal(value(context.meta.robots), 'noindex')
  context.route.query = {}
  assert.equal(value(context.meta.robots), undefined)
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

test('unclaimed and legacy responses conceal associated builders and expose only a disabled claim placeholder', async () => {
  for (const item of [
    project,
    { ...project, builders: [] },
    { ...project, claimStatus: undefined },
    { ...project, stage: 'Building' },
    { ...project, stage: 'Experiment' },
  ]) {
    const { html } = await render({ item })
    assert.match(html, /Unclaimed Project/)
    assert.match(html, /No verified Builder yet/)
    assert.match(html, /Are you the creator of this project\? Claim it to connect your Builder profile\./)
    assert.match(html, /<button\b[^>]*disabled[^>]*>[\s\S]*?Claim This Project[\s\S]*?<\/button>/)
    assert.match(html, /Coming soon/)
    assert.doesNotMatch(html, /Real Builder|real-builder|Meet the Builder|\bClaimed\b|Browse Builders|Not listed yet|View Builder Profile|href="\/(?:claim|login)/)
  }
  const { root } = await mount()
  const claimButton = find(root, item => item.type === 'button' && textOf(item).includes('Claim This Project'))
  assert.ok(claimButton)
  assert.equal(claimButton.props.disabled, true)
  assert.equal(claimButton.props.type, 'button')
  assert.equal(claimButton.props.href, undefined)
  assert.equal(claimButton.props.onClick, undefined)
  assert.equal(claimButton.props['aria-describedby'], 'project-claim-coming-soon')
})

test('explicit claimed state renders only valid linked builder data and each profile destination', async () => {
  const item = { ...project, claimStatus: 'claimed', builders: [{ ...project.builders[0], avatarUrl: 'https://example.com/actual-avatar.png' }] }
  const { html } = await render({ item })
  for (const label of ['Meet the Builder', 'Claimed', 'Real Builder', '@real-builder', 'View Builder Profile']) assert.ok(html.includes(label), label)
  assert.match(html, /src="https:\/\/example.com\/actual-avatar.png"/)
  assert.match(html, /href="\/builder\/real-builder"/)
  assert.doesNotMatch(html, /Unclaimed|Browse Builders|Not listed yet|Claim This Project|Elena Rostova|Systems Engineer|VectorFlow|https:\/\/(?:github\.com|x\.com)|Active builder/)
  const multiple = await render({ item: { ...item, builders: [...item.builders, { id: 'second-id', slug: 'second-builder', name: 'Second Builder', avatarUrl: null }] } })
  assert.match(multiple.html, /Second Builder/)
  assert.match(multiple.html, /href="\/builder\/second-builder"/)
  assert.equal(multiple.html.match(/View Builder Profile/g)?.length, 2)
})

test('claimed data inconsistencies hide invalid identities and emit development-only diagnostics', async (t) => {
  const warnings = []
  t.mock.method(console, 'warn', (...args) => warnings.push(args))
  for (const builders of [[], [{ ...project.builders[0], name: ' ' }], [{ ...project.builders[0], slug: '../unsafe' }], [{ ...project.builders[0], id: '' }]]) {
    const { html } = await render({ item: { ...project, claimStatus: 'claimed', builders } })
    assert.match(html, /Builder information unavailable/)
    assert.doesNotMatch(html, /Meet the Builder|\bClaimed\b|Unclaimed|Real Builder|View Builder Profile/)
  }
  assert.equal(warnings.length, 4)
  for (const [, detail] of warnings) {
    assert.equal(detail.projectId, project.id)
    assert.equal(detail.projectSlug, project.slug)
    assert.equal(detail.validBuilderCount, 0)
  }
  const partiallyValid = await render({ item: { ...project, claimStatus: 'claimed', builders: [...project.builders, { id: 'bad', name: 'Invalid Builder', slug: '../bad', avatarUrl: null }] } })
  assert.match(partiallyValid.html, /Meet the Builder/)
  assert.match(partiallyValid.html, /Real Builder/)
  assert.doesNotMatch(partiallyValid.html, /Invalid Builder|\.\.\/bad/)
  assert.equal(warnings.length, 5)
  await render({ component: PageProduction, item: { ...project, claimStatus: 'claimed', builders: [] } })
  assert.equal(warnings.length, 5)
})

test('retry restores content and metadata; loading and a changed slug hide stale content; failed preview falls back', async () => {
  const { root, context } = await mount({ status: 'error', error: { statusCode: 503 } })
  assert.match(textOf(root), /Couldn’t load this project/)
  await find(root, item => item.type === 'button' && textOf(item).includes('Try Again')).props.onClick()
  await flush()
  assert.equal(context.retries, 1)
  assert.match(textOf(root), /Real project tagline/)
  assert.equal(value(context.meta.title), `${project.name} · building.pub`)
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
  assert.equal(value(context.meta.title), 'Another Product · building.pub')
  assert.equal(context.head().link[0].href, 'https://building.pub/product/another-product')
  assert.equal(value(context.meta.ogImage), undefined)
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
