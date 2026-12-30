import { ads } from '../app/utils/site-ads.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createRenderer, defineComponent, h, nextTick, reactive, ref } from 'vue'

const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
const clerkAuth = dataModule('export function useAuth(){return globalThis.__loginPanelTestAuth} export function useClerk(){return {value:globalThis.__loginPanelTestAuth.clerk}}')
const clerkComponents = dataModule(`
  import {defineComponent,h} from ${JSON.stringify(import.meta.resolve('vue'))};
  export const SignIn=defineComponent({
    props:['forceRedirectUrl','signUpForceRedirectUrl'],
    setup:props=>()=>h('clerk-sign-in',{forceRedirectUrl:props.forceRedirectUrl,signUpForceRedirectUrl:props.signUpForceRedirectUrl}),
  });
`)
const filename = fileURLToPath(new URL('../app/components/auth/ClerkLoginPanel.client.vue', import.meta.url))
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
const compiled = compileScript(descriptor, { id: 'login-panel-test', inlineTemplate: true })
const source = stripTypeScriptTypes(compiled.content, { mode: 'transform' })
  .replace(/from ["']vue["']/g, `from ${JSON.stringify(import.meta.resolve('vue'))}`)
  .replace(/from ["']@clerk\/nuxt\/composables["']/g, `from ${JSON.stringify(clerkAuth)}`)
  .replace(/from ["']@clerk\/nuxt\/components["']/g, `from ${JSON.stringify(clerkComponents)}`)
  .replace(/from ["']~~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../${path}.ts`, import.meta.url).href)}`)
  .replace(/from ["']~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../app/${path}.ts`, import.meta.url).href)}`)
const LoginPanel = (await import(dataModule(source))).default
const checkboxPath = fileURLToPath(new URL('../app/components/ui/ParticipationConsent.vue', import.meta.url))
const checkbox = parse(readFileSync(checkboxPath, 'utf8'), { filename: checkboxPath })
const checkboxScript = compileScript(checkbox.descriptor, { id: 'participation', inlineTemplate: true })
const checkboxSource = stripTypeScriptTypes(checkboxScript.content, { mode: 'transform' })
  .replace(/from ["']vue["']/g, `from ${JSON.stringify(import.meta.resolve('vue'))}`)
const ParticipationConsent = (await import(dataModule(checkboxSource))).default

// Exercise the real component's watches, cleanup, props and click handlers.
// Only the browser host and external Clerk widget are replaced.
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
const globals = ['useRoute', 'useState', '$fetch', 'navigateTo', '__loginPanelTestAuth']
const previous = Object.fromEntries(globals.map(key => [key, globalThis[key]]))
let activeApp
afterEach(() => {
  activeApp?.unmount()
  activeApp = undefined
  for (const key of globals) {
    if (previous[key] === undefined) delete globalThis[key]
    else globalThis[key] = previous[key]
  }
})
const flush = async () => { await nextTick(); await new Promise(resolve => setImmediate(resolve)); await nextTick() }
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function mount({ clerk, path = '/login', query = {}, destination = '/', signedIn = true, request = async () => ({ to: '/' }) } = {}) {
  const auth = { clerk, sessionId: ref('active'), isLoaded: ref(true), isSignedIn: ref(signedIn), userId: ref(signedIn ? 'clerk_user_a' : null) }
  const route = reactive({ path, query })
  const calls = [], navigations = []
  const modalOpen = ref(true)
  const state = new Map([['login-modal-open', modalOpen]])
  globalThis.__loginPanelTestAuth = auth
  globalThis.useRoute = () => route
  globalThis.useState = (key, initial) => { if (!state.has(key)) state.set(key, ref(initial())); return state.get(key) }
  globalThis.$fetch = (url, options) => { calls.push({ url, ...options }); return request(url, options) }
  globalThis.navigateTo = async to => { navigations.push(to) }
  const root = node('root')
  activeApp = renderer.createApp(LoginPanel, { destination })
  activeApp.component('UButton', defineComponent({ setup: (_, { attrs, slots }) => () => h('button', attrs, slots.default?.()) }))
  activeApp.component('UiParticipationConsent', ParticipationConsent)
  activeApp.component('NuxtLink', defineComponent({ setup: (_, { attrs, slots }) => () => h('a', attrs, slots.default?.()) }))
  activeApp.component('UCheckbox', defineComponent({
    props: ['modelValue', 'label'], emits: ['update:modelValue'],
    setup: (props, { emit, slots }) => () => h('consent', {
      checked: props.modelValue, label: props.label, toggle: () => emit('update:modelValue', !props.modelValue),
    }, slots.description?.()),
  }))
  activeApp.mount(root)
  return { auth, route, root, calls, navigations, modalOpen }
}
function find(root, predicate) {
  if (predicate(root)) return root
  for (const child of root.children) { const found = find(child, predicate); if (found) return found }
}

test('Clerk redirects for both page and modal flows resume at /login with their safe return path', async () => {
  for (const [path, query, destination, expected] of [
    ['/login', {}, '/', '/login'],
    ['/login', { returnTo: '/admin/projects' }, '/', '/login?returnTo=%2Fadmin%2Fprojects'],
    ['/directory', {}, '/pricing', '/login?returnTo=%2Fpricing'],
  ]) {
    const state = mount({ path, query, destination, signedIn: false })
    const consent = find(state.root, element => element.type === 'consent')
    assert.equal(consent.props.checked, false)
    assert.match(consent.props.label, /at least 18/)
    for (const to of ['/terms', '/privacy']) {
      assert.equal(find(state.root, el => el.type === 'a' && el.props.to === to).props.target, '_blank')
    }
    assert.equal(find(state.root, element => element.type === 'clerk-sign-in'), undefined)
    consent.props.toggle()
    await flush()
    const widget = find(state.root, element => element.type === 'clerk-sign-in')
    assert.equal(widget.props.forceRedirectUrl, expected)
    assert.equal(widget.props.signUpForceRedirectUrl, expected)
    consent.props.toggle()
    await flush()
    assert.equal(find(state.root, element => element.type === 'clerk-sign-in'), undefined)
    assert.equal(state.calls.length, 0)
    activeApp.unmount(); activeApp = undefined
  }
})

test('the login page waits for profile persistence before closing or navigating', async () => {
  const saved = deferred()
  const state = mount({ query: { returnTo: '/directory' }, request: () => saved.promise })
  assert.equal(state.calls[0].url, '/api/auth/redirect-target')
  assert.deepEqual(state.calls[0].query, { returnTo: '/directory' })
  assert.deepEqual(state.navigations, [])
  assert.equal(state.modalOpen.value, true)
  saved.resolve({ to: '/directory' })
  await flush()
  assert.deepEqual(state.navigations, ['/directory'])
  assert.equal(state.modalOpen.value, false)
})

test('inline modal sign-in runs the same persistence endpoint before navigating', async () => {
  const saved = deferred()
  const state = mount({ path: '/', destination: '/pricing', request: () => saved.promise })
  assert.deepEqual(state.calls[0].query, { returnTo: '/pricing' })
  assert.deepEqual(state.navigations, [])
  assert.equal(state.modalOpen.value, true)
  saved.resolve({ to: '/pricing' })
  await flush()
  assert.deepEqual(state.navigations, ['/pricing'])
  assert.equal(state.modalOpen.value, false)
})

test('a failed sync remains visible and can be retried without duplicate requests', async () => {
  const retry = deferred()
  let attempts = 0
  const state = mount({ request: () => ++attempts === 1 ? Promise.reject(new Error('D1 unavailable')) : retry.promise })
  await flush()
  assert.deepEqual(state.navigations, [])
  assert.equal(state.modalOpen.value, true)
  assert.ok(find(state.root, element => element.props.role === 'alert'))
  const button = find(state.root, element => element.type === 'button')
  assert.ok(button)
  const firstClick = button.props.onClick()
  await button.props.onClick()
  assert.equal(attempts, 2)
  retry.resolve({ to: '/' })
  await firstClick
  await flush()
  assert.deepEqual(state.navigations, ['/'])
})

test('an invalid server redirect never closes the modal or navigates', async () => {
  const state = mount({ request: async () => ({ to: 'https://external.example' }) })
  await flush()
  assert.deepEqual(state.navigations, [])
  assert.equal(state.modalOpen.value, true)
  assert.ok(find(state.root, element => element.props.role === 'alert'))
})

test('sign-out invalidates an outstanding completion even when the transport ignores abort', async () => {
  const saved = deferred()
  const state = mount({ request: () => saved.promise })
  state.auth.isSignedIn.value = false
  state.auth.userId.value = null
  await flush()
  assert.equal(state.calls[0].signal.aborted, true)
  saved.resolve({ to: '/' })
  await flush()
  assert.deepEqual(state.navigations, [])
  assert.equal(state.modalOpen.value, true)
})

test('an account switch ignores the previous account response and waits for the new account sync', async () => {
  const old = deferred(), current = deferred()
  let attempts = 0
  const state = mount({ request: () => ++attempts === 1 ? old.promise : current.promise })
  state.auth.userId.value = 'clerk_user_b'
  await flush()
  assert.equal(state.calls[0].signal.aborted, true)
  assert.equal(state.calls.length, 2)
  old.resolve({ to: '/admin/projects' })
  await flush()
  assert.deepEqual(state.navigations, [])
  current.resolve({ to: '/directory' })
  await flush()
  assert.deepEqual(state.navigations, ['/directory'])
})

test('unmount cancels a pending sync and prevents a late navigation', async () => {
  const saved = deferred()
  const state = mount({ request: () => saved.promise })
  activeApp.unmount(); activeApp = undefined
  assert.equal(state.calls[0].signal.aborted, true)
  saved.resolve({ to: '/' })
  await flush()
  assert.deepEqual(state.navigations, [])
})

test('Clerk conversions wait for successful sync and never classify an unrelated session', async (t) => {
  const track = t.mock.method(ads, 'track', () => {})
  for (const [kind, session, expected] of [['signUp', 'active', 'sign_up'], ['signIn', 'active', 'login'], ['signUp', 'old', null]]) {
    track.mock.resetCalls()
    const saved = deferred()
    mount({
      clerk: { client: { [kind]: { status: 'complete', createdSessionId: session } } },
      request: () => saved.promise,
    })
    assert.equal(track.mock.callCount(), 0)
    const signup = expected === 'sign_up' ? { conversion_id: 'server-id', conversion_time: new Date().toISOString() } : undefined
    saved.resolve({ to: '/', signup })
    await flush()
    assert.deepEqual(track.mock.calls.map(call => call.arguments), expected ? [[expected, { ...signup, method: 'clerk' }]] : [])
    activeApp.unmount()
    activeApp = undefined
  }
})
