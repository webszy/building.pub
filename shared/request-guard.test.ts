import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assessCookieWrite } from './request-guard.ts'

test('cookie writes accept same-origin json and reject cross-site form posts', () => {
  assert.equal(assessCookieWrite({
    contentType: 'application/json',
    origin: 'http://localhost:3000',
    fetchSite: 'same-origin',
    requestHost: 'localhost:3000',
  }), 'ok')
  assert.equal(assessCookieWrite({
    contentType: 'application/json',
    origin: null,
    fetchSite: null,
    requestHost: 'localhost:3000',
  }), 'ok')
  assert.equal(assessCookieWrite({
    contentType: 'application/x-www-form-urlencoded',
    origin: 'http://localhost:3000',
    fetchSite: 'same-origin',
    requestHost: 'localhost:3000',
  }), 'invalid_body')
  assert.equal(assessCookieWrite({
    contentType: 'application/json',
    origin: 'https://evil.example',
    fetchSite: 'cross-site',
    requestHost: 'building.pub',
  }), 'forbidden')
  assert.equal(assessCookieWrite({
    contentType: 'application/json',
    origin: null,
    fetchSite: 'cross-site',
    requestHost: 'building.pub',
  }), 'forbidden')
})
