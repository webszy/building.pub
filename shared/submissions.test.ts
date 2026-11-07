import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parseProjectDraft,
  parseSubmissionBody,
  parseSubmissionListQuery,
  slugFromName,
} from './submissions.ts'

test('anonymous submission accepts only a usable http url', () => {
  assert.deepEqual(parseSubmissionBody({ projectUrl: ' HTTPS://Example.com/docs/ ', status: 'approved', role: 'admin' }), {
    ok: true,
    projectUrl: 'HTTPS://Example.com/docs/',
  })
  assert.equal(parseSubmissionBody({}).ok, false)
  assert.equal(parseSubmissionBody({ projectUrl: 'javascript:alert(1)' }).ok, false)
  assert.equal(parseSubmissionBody({ projectUrl: 'ftp://example.com/a' }).ok, false)
  assert.equal(parseSubmissionBody({ projectUrl: `https://example.com/${'a'.repeat(2000)}` }).ok, false)
})

test('review draft fills a slug and rejects unsafe project fields', () => {
  const parsed = parseProjectDraft({
    name: 'Ledger Kit',
    websiteUrl: 'https://example.com/ledger/',
    category: 'Developer Tools',
    stage: 'Building',
  })
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.draft.slug, 'ledger-kit')
  assert.equal(parsed.draft.normalizedUrl, 'https://example.com/ledger')
  assert.equal(parsed.draft.isOpenSource, false)
  assert.equal(parsed.draft.kind, null)
  assert.equal(slugFromName('你好'), null)
  assert.equal(parseProjectDraft({ name: '你好', websiteUrl: 'https://example.com', category: 'Design', stage: 'Launched' }).ok, false)
  assert.equal(parseProjectDraft({
    name: 'Ledger Kit',
    slug: 'Bad Slug',
    websiteUrl: 'https://example.com',
    category: 'Design',
    stage: 'Launched',
  }).ok, false)
  assert.equal(parseProjectDraft({
    name: 'Ledger Kit',
    websiteUrl: 'https://example.com',
    category: 'Open Source',
    stage: 'Launched',
  }).ok, false)
  assert.equal(parseProjectDraft({
    name: 'Ledger Kit',
    websiteUrl: 'javascript:alert(1)',
    category: 'Design',
    stage: 'Launched',
  }).ok, false)
})

test('admin submission list query requires a known status', () => {
  assert.deepEqual(parseSubmissionListQuery({ status: 'pending' }), {
    ok: true,
    query: { page: 1, pageSize: 20, status: 'pending' },
  })
  assert.equal(parseSubmissionListQuery({}).ok, false)
  assert.equal(parseSubmissionListQuery({ status: 'draft' }).ok, false)
  assert.equal(parseSubmissionListQuery({ status: 'approved', pageSize: '51' }).ok, false)
})
