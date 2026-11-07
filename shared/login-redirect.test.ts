import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ADMIN_PROJECTS_PATH,
  isAllowedLoginDestination,
  resolveLoginDestination,
} from './login-redirect.ts'

describe('resolveLoginDestination', () => {
  it('sends an admin home to project review', () => {
    assert.equal(resolveLoginDestination(undefined, true), ADMIN_PROJECTS_PATH)
    assert.equal(resolveLoginDestination(null, true), ADMIN_PROJECTS_PATH)
  })

  it('sends everyone else home', () => {
    assert.equal(resolveLoginDestination(undefined, false), '/')
    assert.equal(resolveLoginDestination('', false), '/')
  })

  it('keeps a safe in-app return path for both roles', () => {
    assert.equal(resolveLoginDestination('/pricing', false), '/pricing')
    assert.equal(resolveLoginDestination('/submit', true), '/submit')
    assert.equal(resolveLoginDestination('/', true), '/')
  })

  it('keeps an admin path only for an admin', () => {
    assert.equal(resolveLoginDestination(ADMIN_PROJECTS_PATH, true), ADMIN_PROJECTS_PATH)
    assert.equal(resolveLoginDestination(ADMIN_PROJECTS_PATH, false), '/')
    assert.equal(resolveLoginDestination('/admin/submissions', true), '/admin/submissions')
    assert.equal(resolveLoginDestination('/admin/submissions', false), '/')
    assert.equal(resolveLoginDestination('/admin', false), '/')
  })

  it('rejects external and confusing values', () => {
    const rejected = [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/%2f%2fevil.example',
      '/pricing?next=https://evil.example',
      '/pricing#frag',
      'pricing',
      '/login',
      '/login/sso-callback',
      '/foo/../admin/submissions',
      '   /pricing',
      '/pricing ',
    ]

    for (const value of rejected) {
      assert.equal(resolveLoginDestination(value, false), '/')
      assert.equal(resolveLoginDestination(value, true), ADMIN_PROJECTS_PATH)
    }
  })
})

describe('isAllowedLoginDestination', () => {
  it('accepts emitted app paths and rejects external urls', () => {
    assert.equal(isAllowedLoginDestination('/'), true)
    assert.equal(isAllowedLoginDestination('/pricing'), true)
    assert.equal(isAllowedLoginDestination(ADMIN_PROJECTS_PATH), true)
    assert.equal(isAllowedLoginDestination('/admin/submissions'), true)
    assert.equal(isAllowedLoginDestination('https://evil.example'), false)
    assert.equal(isAllowedLoginDestination('//evil.example'), false)
  })
})
