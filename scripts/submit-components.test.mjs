import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createRenderer, createSSRApp, defineComponent, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { submissionDraftErrors } from '../shared/submissions.ts'

async function load(file, clientImports = '') {
  const filename = fileURLToPath(new URL(`../app/components/${file}.vue`, import.meta.url))
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const compiled = compileScript(descriptor, {
    id: file,
    inlineTemplate: true,
    templateOptions: clientImports ? { compilerOptions: { hoistStatic: false } } : { ssr: true },
    fs: { fileExists: existsSync, readFile: path => readFileSync(path, 'utf8') },
  })
  const source = stripTypeScriptTypes(clientImports + compiled.content, { mode: 'transform' })
    .replace(/from ["'](vue(?:\/server-renderer)?)["']/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`)
    .replace(/from ["']~~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../${path}.ts`, import.meta.url).href)}`)
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
}
const { default: Begin } = await load('submit/submit_begin')
const { default: Process } = await load('submit/SubmitProcess')
const { default: Done } = await load('submit/SubmitDone')

async function render(component, props = {}, inspect = () => {}) {
  const app = createSSRApp({ render: () => h(component, props) })
  app.component('UIcon', defineComponent({ props: ['name'], setup: props => () => h('span', { 'data-icon': props.name }) }))
  app.component('UButton', defineComponent({ props: ['to', 'disabled', 'loading', 'type'], setup: (props, { attrs, slots }) => () => {
    inspect('button', { ...props, ...attrs })
    return h(props.to ? 'a' : 'button', { ...attrs, href: props.to, disabled: props.disabled, type: props.type }, slots.default?.())
  } }))
  app.component('UFormField', defineComponent({ props: ['label', 'error'], setup: (props, { slots }) => () => h('label', [props.label, slots.default?.(), props.error ? h('span', { role: 'alert' }, props.error) : '']) }))
  for (const [name, tag] of [['UInput', 'input'], ['UTextarea', 'textarea'], ['USelect', 'select']]) {
    app.component(name, defineComponent({ props: ['modelValue', 'disabled', 'items'], setup: (props, { attrs }) => () => {
      inspect(name, { ...props, ...attrs })
      return h(tag, { ...attrs, value: props.modelValue, disabled: props.disabled }, tag === 'select' ? props.items?.map(item => h('option', item)) : undefined)
    } }))
  }
  return renderToString(app)
}
const draft = { projectUrl: 'https://actual.example', name: 'Actual & <Project>', tagline: 'Edited tagline', description: 'Description', logoUrl: '', previewImageUrl: '', category: 'Design', stage: 'Launched' }
const processProps = { draft, errors: {}, extractionStatus: 'success', extractionError: '', extractionNotice: 'Your edits were kept.', submitting: false, submissionError: '' }

test('Begin shows extraction, retry and manual controls without a submission success state', async () => {
  const failed = await render(Begin, { projectUrl: draft.projectUrl, extractionStatus: 'error', error: 'Extraction unavailable' })
  assert.match(failed, /Retry Extraction/)
  assert.match(failed, /Continue Manually/)
  assert.match(failed, /Extraction unavailable/)
  assert.match(failed, /https:\/\/actual.example/)
  assert.doesNotMatch(failed, /Project Submitted|Pending Review|hypergrep/)
  const loading = await render(Begin, { projectUrl: draft.projectUrl, extractionStatus: 'loading', error: '' })
  assert.match(loading, /Extracting/)
  assert.match(loading, /role="status"/)
  assert.match(loading, /disabled/)
})

test('Process renders all editable values, local errors, fallbacks and real submission controls', async () => {
  const html = await render(Process, { ...processProps, errors: { name: 'Fix the project name' }, submissionError: 'Could not save your draft' })
  for (const label of ['Website URL', 'Project Name', 'Tagline', 'Description', 'Logo URL', 'Preview Image URL', 'Category', 'Stage', 'Back', 'Retry Extraction', 'Submit for Review']) assert.ok(html.includes(label), label)
  assert.match(html, /Actual &amp; &lt;Project&gt;/)
  assert.match(html, /Fix the project name/)
  assert.match(html, /Could not save your draft/)
  assert.match(html, /No preview image available/)
  assert.match(html, /Logo unavailable/)
  assert.doesNotMatch(html, /64%|hypergrep|DNS 200|Estimated|Auto-tagging/)
})

test('Process emits edits and final confirmation to the owner, and disables fields during persistence', async () => {
  const updates = []
  let submits = 0
  let back = 0
  let retry = 0
  const controls = []
  await render(Process, {
    ...processProps,
    onUpdate: (...args) => updates.push(args),
    onSubmit: () => submits++, onBack: () => back++, onRetry: () => retry++,
  }, (name, props) => controls.push([name, props]))
  const nameInput = controls.filter(([name]) => name === 'UInput')[1][1]
  nameInput['onUpdate:modelValue']('Final edited name')
  assert.deepEqual(updates, [['name', 'Final edited name']])
  for (const [name, props] of controls) {
    if (name === 'button' && props.onClick) props.onClick()
  }
  assert.equal(back, 1)
  assert.equal(retry, 1)
  assert.equal(submits, 0) // Only the form submit event can finalize the draft.
  const waiting = []
  await render(Process, { ...processProps, submitDisabled: true }, (name, props) => waiting.push([name, props]))
  assert.equal(waiting.find(([, props]) => props.type === 'submit')[1].disabled, true)
  assert.ok(waiting.filter(([name]) => name === 'UInput').every(([, props]) => !props.disabled))
  const busyControls = []
  const busy = await render(Process, { ...processProps, submitting: true }, (name, props) => busyControls.push([name, props]))
  assert.match(busy, /aria-busy="true"/)
  assert.match(busy, /Submitting/)
  for (const [name, props] of busyControls.filter(([name]) => ['UInput', 'UTextarea', 'USelect'].includes(name))) assert.equal(props.disabled, true, name)
})

test('Done renders the real receipt and reset event with no mock promises or unsupported links', async () => {
  let reset = 0
  const submission = { ...draft, id: '11111111-2222-4333-8444-555555555555', status: 'pending', submittedAt: '2026-11-07T00:00:00.000Z' }
  const controls = []
  const html = await render(Done, { submission, onAnother: () => reset++ }, (name, props) => controls.push([name, props]))
  for (const text of ['Project Submitted Successfully!', 'Pending Review', submission.id, submission.submittedAt, 'Explore Projects', 'Submit Another Project']) assert.ok(html.includes(text), text)
  assert.match(html, /Actual &amp; &lt;Project&gt;/)
  assert.match(html, /https:\/\/actual.example/)
  assert.match(html, /href="\/directory"/)
  assert.doesNotMatch(html, /HyperGrep|hypergrep|24h|SUB-7704|claim|\/discover|Priority|Normal Volume|4 Detected/i)
  controls.find(([, props]) => props.onClick)[1].onClick()
  assert.equal(reset, 1)
})

// Mount the client template with its real prompt generator and Vue model bindings.
// Only the host, Nuxt auto-imports and UI primitives are local substitutes.
const { default: SubmissionCard, useAgentPrompt, host } = await load('home/SubmissionCard', `
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
  ${readFileSync(new URL('../app/composables/useAgentPrompt.ts', import.meta.url), 'utf8')}
  export const host = {}
  const useState = () => ref('https://fixture.example')
  const navigateTo = to => host.routes.push(to)
  const navigator = { clipboard: host }
  const fetch = (...args) => host.requests.push(args)
  const $fetch = fetch
`)
const node = (type, text = '') => ({
  type, text, children: [], props: {}, focus() {}, getRootNode() { return this },
  querySelector(selector) { return nodes(this).find(el => el.type === selector) },
})
const renderer = createRenderer({
  createElement: type => Object.assign(new EventTarget(), node(type)),
  createText: text => node('#text', text),
  createComment: () => node('#comment'),
  setText(el, text) { el.text = text },
  setElementText(el, text) { el.text = text; el.children = [] },
  patchProp(el, key, _, value) { el.props[key] = value },
  parentNode: el => el.parent,
  nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1],
  insert(el, parent, anchor) {
    el.parent = parent
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, el)
  },
  remove(el) { el.parent.children.splice(el.parent.children.indexOf(el), 1) },
})
const nodes = el => [el, ...el.children.flatMap(nodes)]
const textOf = el => nodes(el).map(part => part.text).join('').trim()
function mountHome(t) {
  // vModelText checks the active element when switching the bound field in place.
  if (!globalThis.Document) {
    globalThis.Document = EventTarget
    t.after(() => { delete globalThis.Document })
  }
  host.routes = []
  host.requests = []
  host.writeText = t.mock.fn(async () => {})
  const root = node('root')
  let prompt
  const app = renderer.createApp({ setup() {
    prompt = useAgentPrompt().agentPrompt
    return () => h(SubmissionCard)
  } })
  app.component('UIcon', () => h('span'))
  app.component('NuxtLink', (props, { slots }) => h('a', { href: props.to }, slots.default()))
  app.component('UTabs', ({ modelValue, items }, { slots, emit }) => h('div', [
    ...items.map(item => h('button', { type: 'button', onClick: () => emit('update:modelValue', item.value) }, item.label)),
    slots[items.find(item => item.value === modelValue).slot](),
  ]))
  app.mount(root)
  const unmount = () => { if (root.children.length) app.unmount() }
  t.after(unmount)
  const find = type => nodes(root).find(el => el.type === type)
  const button = label => nodes(root).find(el => el.type === 'button' && textOf(el) === label)
  async function click(label) {
    const el = button(label)
    assert.equal(el?.props.type, 'button', label)
    el.props.onClick()
    await nextTick()
  }
  async function fill(value) {
    const input = find('input')
    input.value = value
    input.dispatchEvent(new Event('input'))
    await nextTick()
  }
  return { root, find, button, click, fill, prompt, unmount }
}

test('home switches methods without navigating, keeps separate URLs and routes each native submit once', async (t) => {
  const { root, find, click, fill } = mountHome(t)
  function submit() {
    // Native Enter and the submit button converge on one form handler.
    const form = find('form')
    assert.ok('novalidate' in form.props)
    assert.equal(find('input').props.onKeydown, undefined)
    assert.equal(nodes(form).find(el => el.props.type === 'submit').props.onClick, undefined)
    const event = new Event('submit', { cancelable: true })
    form.props.onSubmit(event)
    assert.equal(event.defaultPrevented, true)
  }
  assert.equal(find('input').props.placeholder, 'Paste your project URL')
  assert.doesNotMatch(textOf(root), /Copy prompt/)
  assert.ok(!nodes(root).some(el => el.props.href?.startsWith('/mcp')))
  const projectUrl = 'https://project.example/' + 'a'.repeat(500)
  const profileUrl = 'https://builder.example/'
  await fill(projectUrl)
  await click('AI Agent')
  assert.equal(find('form'), undefined)
  assert.equal(find('input'), undefined)
  for (const href of ['/mcp', '/mcp#api']) assert.equal(nodes(root).filter(el => el.props.href === href).length, 1)
  await click('Project URL')
  assert.equal(find('input').value, projectUrl)
  await click('Builder')
  assert.equal(find('input').value, '')
  await fill(profileUrl)
  await click('AI Agent')
  await click('Builder URL')
  assert.equal(find('input').value, profileUrl)
  assert.deepEqual(host.routes, [])
  assert.equal(host.writeText.mock.callCount(), 0)
  submit()
  assert.deepEqual(host.routes, [{ path: '/submit', query: { type: 'builder', profileUrl } }])
  await click('Project')
  assert.equal(find('input').value, projectUrl)
  submit()
  assert.deepEqual(host.routes.slice(1), [{ path: '/submit', query: { projectUrl } }])
  assert.deepEqual(host.requests, [])
})

test('home preserves invalid input for the existing submission validator and allows correction', async (t) => {
  const { fill, find, click } = mountHome(t)
  await fill('broken')
  await click('AI Agent')
  await click('Project URL')
  assert.equal(find('input').value, 'broken')
  find('form').props.onSubmit(new Event('submit'))
  assert.deepEqual(host.routes, [{ path: '/submit', query: { projectUrl: 'broken' } }])
  assert.ok(submissionDraftErrors({ ...draft, ...host.routes[0].query }).projectUrl)
  await fill(draft.projectUrl)
  find('form').props.onSubmit(new Event('submit'))
  assert.equal(submissionDraftErrors({ ...draft, ...host.routes[1].query }).projectUrl, undefined)
})

test('home copies only the shared prompt, resets success and offers the entire text on failure', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { fill, click, button, find, prompt } = mountHome(t)
  await fill('https://private.example/')
  await click('AI Agent')
  await click('Copy prompt')
  assert.deepEqual(host.writeText.mock.calls.map(call => call.arguments), [[prompt]])
  assert.doesNotMatch(prompt, /private\.example/)
  assert.ok(button('Copied!'))
  t.mock.timers.tick(2000)
  await nextTick()
  assert.ok(button('Copy prompt'))
  host.writeText = async () => { throw new Error('Clipboard blocked') }
  await click('Copy prompt')
  assert.ok(button('Copy prompt'))
  assert.equal(find('textarea').props.value, prompt)
  assert.ok('readonly' in find('textarea').props)
  await click('Builder')
  assert.ok(button('Copy prompt'))
  assert.equal(find('textarea'), undefined)
  assert.deepEqual([host.routes, host.requests], [[], []])
})

test('late clipboard success and failure are ignored after leaving the agent panel', async (t) => {
  const { click, find, button, unmount } = mountHome(t)
  await click('AI Agent')
  for (const result of ['resolve', 'reject']) {
    const pending = Promise.withResolvers()
    host.writeText = () => pending.promise
    await click('Copy prompt')
    await click('Project URL')
    await click('AI Agent')
    pending[result]()
    await new Promise(resolve => setImmediate(resolve))
    assert.ok(button('Copy prompt'))
    assert.equal(find('textarea'), undefined)
  }
  const pending = Promise.withResolvers()
  host.writeText = () => pending.promise
  await click('Copy prompt')
  unmount()
  const timer = t.mock.method(globalThis, 'setTimeout')
  pending.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(timer.mock.callCount(), 0)
})
