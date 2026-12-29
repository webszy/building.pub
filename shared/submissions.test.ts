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

const structured = {
  projectUrl: 'https://example.com/app?utm_source=test',
  name: 'Example & <Tool> 🚀',
  tagline: 'Tools for builders',
  description: 'Description with "quotes", 中文 and emoji 🚀',
  logoUrl: 'https://example.com/favicon.ico?a=1&b=2',
  previewImageUrl: 'https://example.com/og.png',
  category: 'Developer Tools',
  stage: 'Building',
}

test('structured submissions preserve all editable fields and strip admin-owned input', () => {
  const result = parseSubmissionBody({ ...structured, status: 'approved', reviewedBy: 'attacker', reviewedAt: 'now', projectId: 'chosen', publishedAt: 'now', role: 'admin' })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.project, {
    name: structured.name, tagline: structured.tagline, description: structured.description,
    logoUrl: structured.logoUrl, previewImageUrl: structured.previewImageUrl, category: structured.category, stage: structured.stage,
  })
  assert.equal(result.projectUrl, structured.projectUrl)
  assert.equal(Object.hasOwn(result, 'status'), false)
})

test('any partial structured field selects strict project validation instead of a URL-only write', () => {
  for (const [key, value] of Object.entries(structured).filter(([key]) => key !== 'projectUrl')) {
    assert.deepEqual(parseSubmissionBody({ projectUrl: structured.projectUrl, [key]: value }), { ok: false, code: 'INVALID_PROJECT' }, key)
  }
  for (const key of ['name', 'category', 'stage']) {
    const partial = Object.fromEntries(Object.entries(structured).filter(([field]) => field !== key))
    assert.equal(parseSubmissionBody(partial).ok, false, key)
  }
})

test('structured validation matches Project limits, enums, text types and image URL rules', () => {
  const badValues: Record<string, unknown[]> = {
    projectUrl: ['', 'javascript:alert(1)', 'https://user:pass@example.com', 'https://example.com/' + 'x'.repeat(2000)],
    name: ['', '   ', 'x'.repeat(81), null, 42],
    tagline: ['x'.repeat(141), 42, {}],
    description: ['x'.repeat(2001), 42, []],
    logoUrl: ['javascript:alert(1)', 'data:image/png;base64,abc', 'https://user:pass@example.com/image', 'x'.repeat(2001), 42],
    previewImageUrl: ['file:///tmp/pic.png', '/image.png', 42],
    category: ['Open Source', '', 'design', 42],
    stage: ['pending', '', 'building', 42],
    kind: ['invalid', 42],
    isOpenSource: [true],
  }
  for (const [key, values] of Object.entries(badValues)) {
    for (const value of values) assert.equal(parseSubmissionBody({ ...structured, [key]: value }).ok, false, `${key}: ${JSON.stringify(value)}`)
  }
  assert.equal(parseSubmissionBody({ ...structured, name: '中文项目', tagline: '', description: null, logoUrl: null, previewImageUrl: '' }).ok, true)
  assert.equal(parseSubmissionBody({ ...structured, name: 'x'.repeat(80), tagline: 'x'.repeat(140), description: 'x'.repeat(2000) }).ok, true)
})
