import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ProjectUrlError,
  formatProjectPublishedAt,
  normalizeProjectUrl,
  parseProjectListQuery,
  projectSearchPattern,
} from './projects.ts'

test('project URL normalization removes tracking noise and keeps identity', () => {
  assert.equal(
    normalizeProjectUrl('HTTPS://Example.COM:443/Docs/?b=2&utm_source=ads&a=1#section'),
    'https://example.com/Docs?a=1&b=2',
  )
  assert.equal(normalizeProjectUrl('http://Example.com:80/path/'), 'http://example.com/path')
  assert.equal(normalizeProjectUrl('https://www.example.com'), 'https://www.example.com/')
  assert.equal(normalizeProjectUrl('https://example.com/'), 'https://example.com/')
  assert.notEqual(
    normalizeProjectUrl('https://www.example.com/a'),
    normalizeProjectUrl('https://example.com/a'),
  )
  assert.equal(
    normalizeProjectUrl('https://example.com/a?UTM_Medium=email&fbclid=1&ref=twitter&keep=yes'),
    'https://example.com/a?keep=yes',
  )
})

test('project URL normalization rejects unsupported addresses', () => {
  for (const input of ['', 'not a url', 'javascript:alert(1)', 'ftp://example.com/a', 'https://user:pass@example.com/a']) {
    assert.throws(() => normalizeProjectUrl(input), ProjectUrlError)
  }
})

test('project list query accepts bounded filters and rejects invalid values', () => {
  assert.deepEqual(parseProjectListQuery({}), {
    ok: true,
    query: { page: 1, pageSize: 12, sort: 'published' },
  })
  assert.deepEqual(parseProjectListQuery({
    page: '2',
    pageSize: '1',
    category: 'Design',
    stage: 'Launched',
    q: '  Ledger  ',
    sort: 'name_desc',
  }), {
    ok: true,
    query: {
      page: 2,
      pageSize: 1,
      sort: 'name_desc',
      category: 'Design',
      stage: 'Launched',
      q: 'Ledger',
    },
  })
  assert.equal(parseProjectListQuery({ page: '0' }).ok, false)
  assert.equal(parseProjectListQuery({ pageSize: '51' }).ok, false)
  assert.equal(parseProjectListQuery({ sort: 'updated' }).ok, false)
  assert.equal(parseProjectListQuery({ category: 'Open Source' }).ok, false)
  assert.equal(parseProjectListQuery({ stage: 'Draft' }).ok, false)
  assert.equal(parseProjectListQuery({ q: 'x'.repeat(81) }).ok, false)
  assert.equal(parseProjectListQuery({ page: ['1'] }).ok, false)
})

test('search pattern escapes LIKE wildcards and publication time is stable in UTC', () => {
  assert.equal(projectSearchPattern('100%_done'), '%100\\%\\_done%')
  assert.equal(formatProjectPublishedAt('2026-11-01T00:00:00.000Z'), '1 Nov 2026')
})
