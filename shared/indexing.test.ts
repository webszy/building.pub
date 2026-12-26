import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INDEXABLE_PATHS, isIndexablePath, renderRobotsTxt, renderSitemapXml } from './indexing.ts'

const siteUrl = 'https://building.pub'

test('robots.txt allows only the public paths and points at the sitemap', () => {
  assert.equal(renderRobotsTxt(siteUrl), [
    'User-agent: *',
    'Allow: /$',
    'Allow: /our-vision$',
    'Allow: /directory$',
    'Allow: /builders$',
    'Allow: /submit$',
    'Allow: /discover$',
    'Allow: /products$',
    'Allow: /categories$',
    'Allow: /about$',
    'Allow: /builder/',
    'Allow: /product/',
    'Allow: /products/',
    'Disallow: /',
    '',
    'Sitemap: https://building.pub/sitemap.xml',
    '',
  ].join('\n'))
  assert.equal(
    renderRobotsTxt('https://building.pub/'),
    renderRobotsTxt(siteUrl),
  )
})

test('sitemap.xml lists only the public urls', () => {
  const xml = renderSitemapXml(siteUrl)
  assert.equal(xml, [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url><loc>https://building.pub/</loc></url>',
    '  <url><loc>https://building.pub/our-vision</loc></url>',
    '  <url><loc>https://building.pub/directory</loc></url>',
    '  <url><loc>https://building.pub/builders</loc></url>',
    '  <url><loc>https://building.pub/submit</loc></url>',
    '  <url><loc>https://building.pub/discover</loc></url>',
    '  <url><loc>https://building.pub/products</loc></url>',
    '  <url><loc>https://building.pub/categories</loc></url>',
    '  <url><loc>https://building.pub/about</loc></url>',
    '</urlset>',
    '',
  ].join('\n'))
  assert.equal(renderSitemapXml('https://building.pub/'), xml)
  assert.equal(xml.includes('/login'), false)
  assert.equal(xml.includes('/pricing'), false)
  assert.equal(xml.includes('/admin'), false)
})

test('public pages and detail paths are indexable only without a query', () => {
  for (const path of [...INDEXABLE_PATHS, '/builder/ada', '/product/tool', '/products/tool']) {
    assert.equal(isIndexablePath(path), true)
    assert.equal(isIndexablePath(path, true), false)
  }
  for (const path of ['/login', '/pricing', '/privacy', '/terms', '/refund-policy', '/admin/projects', '/admin/submissions', '/our-vision/', '/builders/', '/directory/', '/builder', '/builder/', '/product', '/product/', '/products/', '/product/tool/extra']) {
    assert.equal(isIndexablePath(path), false)
  }
})
