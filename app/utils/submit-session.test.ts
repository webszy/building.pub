import assert from 'node:assert/strict'
import { test } from 'node:test'
import { submissionDraftErrors } from '../../shared/submissions.ts'
import { createSubmitSession, type SubmitTransport } from './submit-session.ts'

const metadata = {
  success: true,
  data: {
    title: 'Extracted & Title', description: 'Extracted description', faviconUrl: 'https://example.com/icon.png', imageUrl: 'https://example.com/og.png',
    finalUrl: 'https://redirect.example', canonicalUrl: 'https://canonical.example',
  },
}
const receipt = { success: true, data: { id: '11111111-2222-4333-8444-555555555555', status: 'pending', submittedAt: '2026-11-07T00:00:00.000Z' } }
const transport: SubmitTransport = { extract: async () => metadata, submit: async () => receipt }
function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
async function ready(overrides: Partial<SubmitTransport> = {}) {
  const session = createSubmitSession({ ...transport, ...overrides })
  session.update('projectUrl', 'https://example.com/entered?ref=visitor')
  await session.extract()
  session.update('category', 'Developer Tools')
  session.update('stage', 'Building')
  return session
}

test('metadata fills editable suggestions without submitting or replacing the entered URL', async () => {
  let writes = 0
  const session = await ready({ submit: async () => { writes++; return receipt } })
  assert.equal(writes, 0)
  assert.equal(session.state.step, 'process')
  assert.deepEqual(session.state.draft, {
    projectUrl: 'https://example.com/entered?ref=visitor', name: 'Extracted & Title', tagline: 'Extracted description', description: 'Extracted description',
    logoUrl: 'https://example.com/icon.png', previewImageUrl: 'https://example.com/og.png', category: 'Developer Tools', stage: 'Building',
  })
  assert.equal(session.state.confirmed, null)
})

test('missing metadata fields remain empty and long suggestions require explicit edits', async () => {
  const session = await ready({ extract: async () => ({ success: true, data: { title: null, description: null, faviconUrl: null, imageUrl: null } }) })
  assert.equal(session.state.draft.name, '')
  assert.equal(session.state.draft.logoUrl, '')
  assert.ok(submissionDraftErrors(session.state.draft).name)
  const long = await ready({ extract: async () => ({ success: true, data: { ...metadata.data, title: 'x'.repeat(90), description: 'y'.repeat(300) } }) })
  assert.equal(long.state.draft.name.length, 90)
  assert.equal(long.state.draft.tagline.length, 300)
  assert.ok(submissionDraftErrors(long.state.draft).name)
  assert.ok(submissionDraftErrors(long.state.draft).tagline)
  await long.submit()
  assert.equal(long.state.step, 'process')
  assert.equal(long.state.confirmed, null)
})

test('metadata errors support retry and manual continuation with no mock metadata or submission', async (t) => {
  for (const code of ['FETCH_FAILED', 'FETCH_TIMEOUT', 'RATE_LIMITED', 'PAYLOAD_TOO_LARGE', 'SERVICE_UNAVAILABLE', 'UNSUPPORTED_CONTENT']) {
    await t.test(code, async () => {
      let attempts = 0
      let writes = 0
      const session = createSubmitSession({
        extract: async () => { attempts++; throw { data: { success: false, error: { code } } } },
        submit: async () => { writes++; return receipt },
      })
      session.update('projectUrl', 'https://example.com')
      await session.extract()
      assert.equal(session.state.step, 'begin')
      assert.equal(session.state.extractionStatus, 'error')
      assert.ok(session.state.extractionError)
      await session.extract()
      assert.equal(attempts, 2)
      session.manual()
      assert.equal(session.state.step, 'process')
      assert.equal(session.state.draft.name, '')
      assert.equal(writes, 0)
    })
  }
})

test('new URL extraction ignores a late response for the previous URL', async () => {
  const a = deferred()
  const b = deferred()
  const signals: AbortSignal[] = []
  const session = createSubmitSession({ ...transport, extract: (url, signal) => { signals.push(signal); return url.endsWith('/a') ? a.promise : b.promise } })
  session.update('projectUrl', 'https://example.com/a')
  const old = session.extract()
  session.update('projectUrl', 'https://example.com/b')
  assert.equal(signals[0]?.aborted, true)
  const current = session.extract()
  b.resolve({ success: true, data: { ...metadata.data, title: 'Project B' } })
  await current
  session.update('name', 'Edited B')
  a.resolve({ success: true, data: { ...metadata.data, title: 'Project A' } })
  await old
  assert.equal(session.state.draft.projectUrl, 'https://example.com/b')
  assert.equal(session.state.draft.name, 'Edited B')
  assert.equal(session.state.extractionStatus, 'success')
})

test('retry preserves edits including changes made while the request is in flight', async () => {
  const refreshed = deferred()
  let attempt = 0
  const session = await ready({ extract: async () => ++attempt === 1 ? metadata : refreshed.promise })
  session.update('name', 'My edited name')
  const retry = session.extract()
  session.update('description', 'Typed during refresh')
  refreshed.resolve({ success: true, data: { ...metadata.data, title: 'New title', description: 'New description' } })
  await retry
  assert.equal(session.state.draft.name, 'My edited name')
  assert.equal(session.state.draft.description, 'Typed during refresh')
  assert.equal(session.state.draft.tagline, 'New description')
  assert.match(session.state.extractionNotice, /edited fields were kept/)
  session.update('projectUrl', 'https://different.example')
  assert.equal(session.state.extractionStatus, 'idle')
  assert.equal(session.state.draft.tagline, '')
  assert.equal(session.state.draft.logoUrl, '')
  assert.equal(session.state.draft.name, 'My edited name')
  assert.equal(session.state.draft.description, 'Typed during refresh')
})

test('Back and Continue Manually invalidate pending extraction and keep the current draft', async () => {
  for (const action of ['back', 'manual'] as const) {
    const request = deferred()
    const session = await ready()
    session.update('name', 'Retained draft')
    // A new session transport is unnecessary: use an in-flight second extraction.
    const pending = createSubmitSession({ ...transport, extract: () => request.promise })
    pending.update('projectUrl', session.state.draft.projectUrl)
    pending.update('name', session.state.draft.name)
    const extraction = pending.extract()
    pending[action]()
    request.resolve(metadata)
    await extraction
    assert.equal(pending.state.step, action === 'back' ? 'begin' : 'process')
    assert.equal(pending.state.draft.name, 'Retained draft')
    assert.equal(pending.state.confirmed, null)
  }
  const session = await ready()
  session.update('name', 'Draft across Back')
  session.back()
  session.manual()
  assert.equal(session.state.draft.name, 'Draft across Back')
})

test('timeouts abort extraction and remain recoverable through manual entry', async () => {
  const session = createSubmitSession({ ...transport, extract: (_, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })) }, 5)
  session.update('projectUrl', 'https://example.com')
  await session.extract()
  assert.equal(session.state.extractionStatus, 'error')
  assert.match(session.state.extractionError, /timed out/)
  session.manual()
  assert.equal(session.state.step, 'process')
})

test('duplicate clicks issue one extraction and one submission, and Done waits for the receipt', async () => {
  const fetchResult = deferred()
  const saveResult = deferred()
  let extracts = 0
  let writes = 0
  let sent: unknown
  const session = createSubmitSession({
    extract: () => { extracts++; return fetchResult.promise },
    submit: (body) => { writes++; sent = structuredClone(body); return saveResult.promise },
  })
  session.update('projectUrl', 'https://example.com')
  const extraction = session.extract()
  await session.extract()
  await session.submit()
  assert.equal(extracts, 1)
  assert.equal(writes, 0)
  fetchResult.resolve(metadata)
  await extraction
  session.update('name', 'Final edited project')
  session.update('description', 'Final edited description')
  session.update('category', 'Design')
  session.update('stage', 'Launched')
  const saving = session.submit()
  await session.submit()
  session.update('name', 'Should not change while saving')
  session.back()
  session.reset()
  assert.equal(writes, 1)
  assert.equal(session.state.step, 'process')
  assert.equal(session.state.confirmed, null)
  assert.equal(session.state.draft.name, 'Final edited project')
  assert.deepEqual(sent, { ...session.state.draft })
  saveResult.resolve(receipt)
  await saving
  assert.equal(session.state.step, 'done')
  assert.equal(JSON.parse(JSON.stringify(session.state.confirmed)).id, receipt.data.id)
  assert.equal(JSON.parse(JSON.stringify(session.state.confirmed)).name, 'Final edited project')
  await session.submit()
  assert.equal(writes, 1)
  session.reset()
  assert.equal(session.state.step, 'begin')
  assert.equal(session.state.draft.name, '')
  assert.equal(session.state.draft.projectUrl, '')
  assert.equal(session.state.confirmed, null)
})

test('failed writes, conflicts and invalid success envelopes never produce Done', async (t) => {
  const responses = [
    { success: false, data: null, code: 'ALREADY_PENDING' },
    { success: false, data: null, code: 'ALREADY_PUBLISHED' },
    { success: false, data: null, code: 'SERVICE_UNAVAILABLE' },
    { success: false, data: null, code: 'INTERNAL_ERROR' },
    { success: true, data: { ...receipt.data, id: '' } },
    { success: true, data: { ...receipt.data, status: 'approved' } },
    { success: true, data: { ...receipt.data, submittedAt: 'bad date' } },
    { success: true },
  ]
  for (const response of responses) {
    await t.test(JSON.stringify(response), async () => {
      const session = await ready({ submit: async () => response })
      session.update('name', 'Kept after failure')
      await session.submit()
      assert.equal(session.state.step, 'process')
      assert.equal(session.state.submissionStatus, 'error')
      assert.equal(session.state.confirmed, null)
      assert.equal(session.state.draft.name, 'Kept after failure')
      assert.ok(session.state.submissionError)
    })
  }
})

test('required fields and invalid image URLs block the API write', async () => {
  let writes = 0
  const session = await ready({ submit: async () => { writes++; return receipt } })
  session.update('name', ' ')
  session.update('category', 'Invalid category')
  session.update('stage', 'pending')
  session.update('logoUrl', 'javascript:alert(1)')
  session.update('previewImageUrl', 'not-a-url')
  const errors = submissionDraftErrors(session.state.draft)
  for (const field of ['name', 'category', 'stage', 'logoUrl', 'previewImageUrl'] as const) assert.ok(errors[field])
  await session.submit()
  assert.equal(writes, 0)
  assert.equal(session.state.step, 'process')
})

test('a new page starts at Begin and disposing prevents late responses from reopening it', async () => {
  const session = createSubmitSession(transport)
  assert.equal(session.state.step, 'begin')
  assert.equal(session.state.confirmed, null)
  const response = deferred()
  const pending = await ready({ submit: () => response.promise })
  const save = pending.submit()
  pending.dispose()
  response.resolve(receipt)
  await save
  assert.equal(pending.state.confirmed, null)
  assert.notEqual(pending.state.step, 'done')
})
