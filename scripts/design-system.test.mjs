import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

// Compile our SFCs, isolate Nuxt UI primitives, and exercise the project recipes' actual rendering.
// Nuxt's real component integration is checked by typecheck, build, and the development showcase.
async function loadModule(file, autoImports = '') {
  const filename = fileURLToPath(new URL(`../app/components/${file}.vue`, import.meta.url))
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const compiled = compileScript(descriptor, {
    id: file,
    inlineTemplate: true,
    templateOptions: { ssr: true },
    fs: { fileExists: existsSync, readFile: path => readFileSync(path, 'utf8') },
  })
  const source = stripTypeScriptTypes(`import { computed, useId } from 'vue';\n${autoImports}\n${compiled.content}`, { mode: 'transform' })
    .replace(/from ["'](vue(?:\/server-renderer)?)["']/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`)
    .replace(/from ["']~~\/shared\/policies["']/g, `from ${JSON.stringify(new URL('../shared/policies.ts', import.meta.url).href)}`)
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
}

const loadComponent = async file => (await loadModule(file)).default
const UiPolicyDocument = await loadComponent('ui/PolicyDocument')
const UiParticipationConsent = await loadComponent('ui/ParticipationConsent')
const UiAsyncState = await loadComponent('ui/AsyncState')
const UiMetricGrid = await loadComponent('ui/MetricGrid')
const UiDetailList = await loadComponent('ui/DetailList')
const MarketingFeatureGrid = await loadComponent('marketing/FeatureGrid')
const MarketingFaqSection = await loadComponent('marketing/FaqSection')

async function render(component, props = {}, slots = {}, clicks = []) {
  const app = createSSRApp({ render: () => h(component, props, slots) })
  app.component('UiPolicyDocument', UiPolicyDocument)
  app.component('UCheckbox', defineComponent({
    props: ['modelValue', 'label'],
    setup: (props, { slots }) => () => h('label', [h('input', { type: 'checkbox', checked: props.modelValue }), props.label, slots.description?.()]),
  }))
  app.component('NuxtLink', defineComponent({
    props: ['to'], setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()),
  }))
  app.component('UiAsyncState', UiAsyncState)
  app.component('USkeleton', defineComponent({ setup: () => () => h('span', 'skeleton') }))
  app.component('UCard', defineComponent({ props: ['as'], setup: (props, { slots }) => () => h(props.as || 'div', slots.default?.()) }))
  app.component('UEmpty', defineComponent({ props: ['title', 'description'], setup: props => () => h('div', [props.title, props.description]) }))
  app.component('UAlert', defineComponent({ props: ['title', 'description'], setup: (props, { slots }) => () => h('div', [props.title, props.description, slots.actions?.()]) }))
  app.component('UButton', defineComponent({ setup: (_, { attrs, slots }) => {
    if (attrs.onClick) clicks.push(attrs.onClick)
    return () => h('button', slots.default?.())
  } }))
  app.component('UIcon', defineComponent({ setup: () => () => h('span', { 'aria-hidden': 'true' }) }))
  app.component('UAccordion', defineComponent({ props: ['items'], setup: (props, { slots }) => () => h('div', props.items.map(item => h('div', [item.label, slots.body?.({ item })]))) }))
  return renderToString(app)
}

function templateOf(path) {
  const file = new URL('../app/' + path + '.vue', import.meta.url)
  return parse(readFileSync(file, 'utf8')).descriptor.template.content
}

function linkLabels(html, href) {
  return [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)]
    .filter(([, to]) => to === href)
    .map(([, , content]) => content.replace(/<[^>]+>/g, '').trim())
}

test('sidebar switches between guest tracking and account links on the same mounted instance', async () => {
  const sidebar = await loadModule('site/Sidebar', `
    import { ref } from 'vue'
    export const applicant = ref('user_1')
    export let mount
    const useApplicant = () => applicant
    const useRoute = () => ({ path: '/submissions' })
    const useSiteChrome = () => ({ desktopOpen: true, sidebarOpen: true, isDesktop: ref(true), closeMobileSidebar() {} })
    const window = { matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {} }
    const onMounted = callback => { mount = callback }
    const onBeforeUnmount = () => {}
    const watch = () => {}
  `)
  // Re-render the same setup closure so a one-time read of the owner would fail.
  const component = sidebar.default
  const view = component.setup()
  function sectionLinks(page, label) {
    const section = [...page.matchAll(/<p\b[^>]*>([^<]+)<\/p>\s*<ul\b[^>]*>(.*?)<\/ul>/gs)]
      .find(([, heading]) => heading === label)
    assert.ok(section, `Missing sidebar section: ${label}`)
    return section[2]
  }
  const html = async () => {
    const page = await render({ ...component, setup: () => view })
    assert.deepEqual(linkLabels(page, '/mcp'), ['MCP &amp; API'])
    assert.deepEqual(linkLabels(sectionLinks(page, 'Submissions'), '/mcp'), ['MCP &amp; API'])
    return page
  }
  const guest = await html()
  assert.match(sectionLinks(guest, 'Submissions'), /href="\/submissions"[^>]*aria-current="page"[^>]*>.*?Track submission<\/a>/)
  assert.doesNotMatch(guest, />Workspace<\/p>|href="\/manage"|My submissions/)
  sidebar.mount()
  const signedIn = await html()
  const workspace = sectionLinks(signedIn, 'Workspace')
  assert.match(workspace, /href="\/manage"[^>]*>.*?My listings<\/a>/)
  assert.match(workspace, /href="\/submissions"[^>]*aria-current="page"[^>]*>.*?My submissions<\/a>/)
  assert.doesNotMatch(signedIn, /Track submission/)
  for (const owner of ['', 'guest']) {
    sidebar.applicant.value = owner
    assert.equal(await html(), guest)
  }
})

test('submission and claim consent keeps the age declaration and both policy links', async () => {
  const html = await render(UiParticipationConsent, { modelValue: false })
  assert.match(html, /type="checkbox"/)
  assert.doesNotMatch(html, / checked/)
  assert.match(html, /at least 18/)
  for (const path of ['/terms', '/privacy']) {
    assert.match(html, new RegExp(`href="${path}"[^>]*target="_blank"`))
  }
})

test('homepage keeps policy links in the menu and shows only the selected submission method', async () => {
  assert.match(templateOf('pages/index'), /<HomeDirectory\b/)
  assert.match(templateOf('components/home/Directory'), /<HomeSubmissionCard\b/)
  const card = defineComponent({
    props: { copyFailed: Boolean, method: { type: String, default: 'url' } },
    components: {
      UTabs: defineComponent({
        props: ['modelValue', 'items', 'ui'],
        setup: (props, { slots }) => () => h('div', slots[props.modelValue]()),
      }),
    },
    template: templateOf('components/home/SubmissionCard'),
    setup: () => ({
      mode: { name: 'Project', placeholder: 'Paste your project URL', action: 'Submit project' },
      modes: [], methods: [], tabUi: {}, urls: { Project: '' }, copied: false, agentPrompt: 'Manual copy text',
      SUBMISSION_URL_MAX: 2000, continueProject() {}, copyPrompt() {}, selectPrompt() {},
    }),
  })
  const html = await render(card)
  assert.match(html, /href="\/privacy"[^>]*>Privacy Policy<\/a>/)
  assert.match(html, /href="\/terms"[^>]*>Terms of Service<\/a>/)
  const outsideOptions = markup => markup.replace(/<details\b.*?<\/details>/gs, '')
  assert.match(outsideOptions(html), /Paste your project URL/)
  assert.match(html, /Review the details before submitting\./)
  assert.doesNotMatch(html, /Copy prompt|href="\/mcp|With AI/)
  const visible = outsideOptions(await render(card, { method: 'agent' }))
  assert.doesNotMatch(visible, /<form|<input|Submit project/)
  assert.match(visible, /Paste the prompt into your coding agent\./)
  assert.ok([...visible.matchAll(/<button\b.*?<\/button>/gs)].some(([button]) => button.includes('Copy prompt')))
  assert.deepEqual(linkLabels(visible, '/mcp'), ['MCP'])
  assert.deepEqual(linkLabels(visible, '/mcp#api'), ['API'])
  assert.doesNotMatch(visible, /href="\/mcp#prompt"/)
  const fallback = outsideOptions(await render(card, { method: 'agent', copyFailed: true }))
  assert.match(fallback, /href="\/mcp#prompt"/)
  assert.match(fallback, /<textarea[^>]*readonly[^>]*>Manual copy text<\/textarea>/)
  const docs = templateOf('pages/mcp')
  assert.match(docs, /id="api"/)
  assert.match(docs, /id="prompt"/)
})

test('policy pages share navigation and every section reference resolves', async () => {
  assert.equal(existsSync(new URL('../app/pages/refund-policy.vue', import.meta.url)), false)
  const pages = new Map()
  for (const [path, title] of [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service']]) {
    const html = await render(defineComponent({ template: templateOf('pages' + path) }))
    assert.match(html, new RegExp('<h1[^>]*>' + title + '</h1>'))
    assert.doesNotMatch(html, /\/refund-policy|Refund Policy/i)
    assert.match(html, /Effective on the day building.pub opens to the public/)
    assert.doesNotMatch(html, /during testing|has not been published|pending before launch/i)
    assert.ok(html.includes('mailto:support@building.pub'))
    pages.set(path, html)
  }
  for (const [path, html] of pages) {
    for (const target of pages.keys()) assert.ok(html.includes('href="' + target + '"'))
    for (const [, page, hash] of html.matchAll(/href="([^"#]*)#([\w-]+)"/g)) {
      assert.ok(pages.get(page || path)?.includes('id="' + hash + '"'), path + ' → ' + page + '#' + hash)
    }
  }
  for (const path of ['/terms', '/privacy']) assert.ok(pages.get(path).includes('mailto:privacy@building.pub'))
  assert.match(pages.get('/privacy'), /id="requests"/)
})

test('ready renders only the default content', async () => {
  const html = await render(UiAsyncState, {}, { default: () => 'Ready content' })
  assert.match(html, /Ready content/)
  assert.doesNotMatch(html, /aria-busy|role="alert"|skeleton/)
})

test('loading announces progress and hides previously loaded data', async () => {
  const html = await render(UiAsyncState, { status: 'loading', loadingLabel: 'Loading records' }, { default: () => 'Sensitive previous value' })
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /role="status"/)
  assert.match(html, /Loading records/)
  assert.doesNotMatch(html, /Sensitive previous value/)
})

test('custom loading content replaces skeletons while preserving announcement', async () => {
  const html = await render(UiAsyncState, { status: 'loading' }, { loading: () => 'Custom loader' })
  assert.match(html, /Custom loader/)
  assert.match(html, /role="status"/)
  assert.doesNotMatch(html, /skeleton/)
})

test('empty and error never leak the success slot', async () => {
  for (const status of ['empty', 'error']) {
    const html = await render(UiAsyncState, { status }, { default: () => 'Stale content' })
    assert.doesNotMatch(html, /Stale content/)
    assert.match(html, status === 'error' ? /role="alert"/ : /Nothing here yet/)
  }
})

test('retry is explicit and emits once per activation', async () => {
  const clicks = []
  let retries = 0
  const html = await render(UiAsyncState, { status: 'error', retryLabel: 'Retry', onRetry: () => retries++ }, {}, clicks)
  assert.match(html, /Retry/)
  assert.equal(retries, 0)
  assert.equal(clicks.length, 1)
  clicks[0]()
  assert.equal(retries, 1)
  assert.doesNotMatch(await render(UiAsyncState, { status: 'error' }), /<button/)
})

test('metric grid preserves zero and exposes a semantic accessible list', async () => {
  const html = await render(UiMetricGrid, { label: 'Metrics', items: [{ id: 'zero', label: 'Count', value: 0 }] })
  assert.match(html, /aria-label="Metrics"/)
  assert.match(html, /<dl/)
  assert.match(html, /<dt[^>]*>Count/)
  assert.match(html, />0</)
})

test('list components infer empty and respect explicit error even with data', async () => {
  for (const component of [UiMetricGrid, UiDetailList, MarketingFeatureGrid]) {
    assert.match(await render(component, { label: 'Example', items: [] }), /data-state="empty"/)
    const html = await render(component, { label: 'Example', items: [{ id: 'hidden', label: 'Hidden', title: 'Hidden', description: 'Hidden', value: 1 }], status: 'error' })
    assert.match(html, /role="alert"/)
    assert.doesNotMatch(html, />Hidden</)
  }
})

test('detail list distinguishes missing values from zero and escapes untrusted text', async () => {
  const html = await render(UiDetailList, { label: 'Details', items: [{ id: 'zero', label: 'Zero', value: 0 }, { id: 'null', label: 'Missing', value: null }, { id: 'html', label: 'Text', value: '<script>danger()</script>' }] })
  assert.match(html, />0</)
  assert.match(html, /Not provided/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>/)
})

test('detail scoped value slot receives its item', async () => {
  const html = await render(UiDetailList, { label: 'Details', items: [{ id: 'id', label: 'Item', value: 'raw' }] }, { value: ({ item }) => `Formatted ${item.value}` })
  assert.match(html, /Formatted raw/)
})

test('feature grid renders feature content and per-item action slots', async () => {
  const html = await render(MarketingFeatureGrid, { label: 'Features', items: [{ id: 'reuse', title: 'Reuse', description: 'Existing components' }] }, { footer: ({ item }) => `Action for ${item.id}` })
  assert.match(html, /<ul/)
  assert.match(html, /<h2[^>]*>Reuse/)
  assert.match(html, /Action for reuse/)
})

test('FAQ links its section title and provides scoped answers and footer', async () => {
  const html = await render(MarketingFaqSection, { title: 'Questions', items: [{ value: 'one', label: 'Question?', content: 'Answer' }] }, { answer: ({ item }) => `Custom ${item.content}`, footer: () => 'Contact support' })
  const id = html.match(/aria-labelledby="([^"]+)"/)?.[1]
  assert.ok(id)
  assert.ok(html.includes(`id="${id}"`))
  assert.match(html, /Custom Answer/)
  assert.match(html, /Contact support/)
  assert.match(await render(MarketingFaqSection, { title: 'Questions', items: [] }), /No questions yet/)
})
