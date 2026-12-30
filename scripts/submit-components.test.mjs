import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

async function load(file) {
  const filename = fileURLToPath(new URL(`../app/components/submit/${file}.vue`, import.meta.url))
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const compiled = compileScript(descriptor, { id: file, inlineTemplate: true, templateOptions: { ssr: true }, fs: { fileExists: existsSync, readFile: path => readFileSync(path, 'utf8') } })
  const source = stripTypeScriptTypes(compiled.content, { mode: 'transform' })
    .replace(/from ["'](vue(?:\/server-renderer)?)["']/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`)
    .replace(/from ["']~~\/([^"']+)["']/g, (_, path) => `from ${JSON.stringify(new URL(`../${path}.ts`, import.meta.url).href)}`)
  return (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default
}
const Begin = await load('submit_begin')
const Process = await load('SubmitProcess')
const Done = await load('SubmitDone')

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
