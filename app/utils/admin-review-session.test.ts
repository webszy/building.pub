import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SubmissionPublic } from '~~/shared/submissions'
import { createAdminReviewSession } from './admin-review-session.ts'

function submission(id: string, url: string): SubmissionPublic {
  return {
    id,
    url,
    normalizedUrl: url,
    status: 'pending',
    projectId: null,
    submittedAt: '2026-11-07T00:00:00.000Z',
    reviewedAt: null,
    reviewedBy: null,
    name: null,
    tagline: null,
    description: null,
    logoUrl: null,
    previewImageUrl: null,
    category: null,
    stage: null,
  }
}

test('a later selection ignores an older detail and keeps the edited submission', () => {
  const session = createAdminReviewSession()
  const tokenA = session.open('submission-a')
  const tokenB = session.open('submission-b')
  assert.equal(tokenA !== null && tokenB !== null && tokenA !== tokenB, true)

  assert.equal(session.applyDetail(tokenB!, submission('submission-b', 'https://b.example')), true)
  session.state.form.name = 'Edited Project B'
  session.state.form.websiteUrl = 'https://b.example/edited'

  assert.equal(session.applyDetail(tokenA!, submission('submission-a', 'https://a.example')), false)
  assert.equal(session.state.selectedId, 'submission-b')
  assert.equal(session.state.detail?.id, 'submission-b')
  assert.equal(session.state.formOwnerId, 'submission-b')
  assert.equal(session.state.form.name, 'Edited Project B')
  assert.equal(session.state.form.websiteUrl, 'https://b.example/edited')

  const approvedId = session.beginApprove()
  assert.equal(approvedId, 'submission-b')
  assert.notEqual(approvedId, 'submission-a')
  assert.equal(session.state.form.name, 'Edited Project B')
})

test('an older detail cannot apply before the current selection returns', () => {
  const session = createAdminReviewSession()
  const tokenA = session.open('submission-a')
  const tokenB = session.open('submission-b')

  assert.equal(session.applyDetail(tokenA!, submission('submission-a', 'https://a.example')), false)
  assert.equal(session.state.detail, null)
  assert.equal(session.state.formOwnerId, '')

  assert.equal(session.applyDetail(tokenB!, submission('submission-b', 'https://b.example')), true)
  assert.equal(session.beginApprove(), 'submission-b')
})

test('closing the panel drops an in-flight detail response', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-a')
  assert.equal(session.close(), true)
  assert.equal(session.applyDetail(token!, submission('submission-a', 'https://a.example')), false)
  assert.equal(session.failDetail(token!, 'late failure'), false)
  assert.equal(session.state.selectedId, '')
  assert.equal(session.state.detail, null)
  assert.equal(session.state.form.name, '')
  assert.equal(session.beginApprove(), null)
})

test('leaving the tab invalidates an in-flight detail before the next list loads', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-a')
  session.state.form.name = 'Draft from the previous tab'
  assert.equal(session.close(), true)
  assert.equal(session.state.form.name, '')
  assert.equal(session.applyDetail(token!, submission('submission-a', 'https://a.example')), false)
  assert.equal(session.state.selectedId, '')
  assert.equal(session.state.formOwnerId, '')
  assert.equal(session.state.form.name, '')
})

test('an in-flight review action rejects a second action and a panel close', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-a')
  session.applyDetail(token!, submission('submission-a', 'https://a.example'))
  session.state.form.name = 'Project A'

  assert.equal(session.beginApprove(), 'submission-a')
  assert.equal(session.beginApprove(), null)
  assert.equal(session.beginReject(), null)
  assert.equal(session.open('submission-b'), null)
  assert.equal(session.close(), false)
  assert.equal(session.state.action, 'approve')
  assert.equal(session.state.selectedId, 'submission-a')
  assert.equal(session.state.form.name, 'Project A')
})

test('a failed review keeps the same submission so it can be retried', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-a')
  session.applyDetail(token!, submission('submission-a', 'https://a.example'))
  session.state.form.name = 'Project A'
  assert.equal(session.beginReject(), 'submission-a')

  session.finishAction({ ok: false, message: 'This submission was already reviewed.' })
  assert.equal(session.state.action, '')
  assert.equal(session.state.detail?.id, 'submission-a')
  assert.equal(session.state.formOwnerId, 'submission-a')
  assert.equal(session.state.form.name, 'Project A')
  assert.equal(session.state.formError, 'This submission was already reviewed.')
  assert.equal(session.beginReject(), 'submission-a')
})

test('approve and reject refuse a form that belongs to a different submission', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-b')
  session.applyDetail(token!, submission('submission-b', 'https://b.example'))
  session.state.form.name = 'Edited Project B'
  session.state.detail = submission('submission-a', 'https://a.example')

  assert.equal(session.beginApprove(), null)
  assert.equal(session.beginReject(), null)
  assert.equal(session.state.action, '')
  assert.equal(session.state.form.name, 'Edited Project B')
})

test('a successful action clears the panel and ignores the old detail response', () => {
  const session = createAdminReviewSession()
  const token = session.open('submission-a')
  session.applyDetail(token!, submission('submission-a', 'https://a.example'))
  assert.equal(session.beginApprove(), 'submission-a')
  session.finishAction({ ok: true })

  assert.equal(session.applyDetail(token!, submission('submission-a', 'https://a.example')), false)
  assert.equal(session.state.selectedId, '')
  assert.equal(session.state.detail, null)
  assert.equal(session.state.action, '')
  assert.equal(session.state.formOwnerId, '')
})

test('structured details prefill every editable field only after the current identity matches', () => {
  const session = createAdminReviewSession()
  const a = session.open('a')!
  const b = session.open('b')!
  const detailed = { ...submission('b', 'https://b.example'), name: 'Submitted B', tagline: 'B tagline', description: 'B description', logoUrl: 'https://b.example/icon.png', previewImageUrl: 'https://b.example/og.png', category: 'Design' as const, stage: 'Launched' as const }
  assert.equal(session.applyDetail(b, detailed), true)
  for (const key of ['name', 'tagline', 'description', 'logoUrl', 'previewImageUrl', 'category', 'stage'] as const) assert.equal(session.state.form[key], detailed[key])
  session.state.form.tagline = 'Admin edited B'
  assert.equal(session.applyDetail(a, { ...detailed, id: 'a', name: 'A', category: 'Web Apps', stage: 'Building' }), false)
  assert.equal(session.state.form.name, 'Submitted B')
  assert.equal(session.state.form.tagline, 'Admin edited B')
  assert.equal(session.state.form.category, 'Design')
  assert.equal(session.beginApprove(), 'b')
})
