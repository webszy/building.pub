import assert from 'node:assert/strict'
import { test } from 'node:test'
import { builderGraph, homeGraph, listGraph, projectGraph, serializeGraph } from '../shared/geo.ts'

const dates = { publishedAt: '2025-10-10T08:00:00.000Z', updatedAt: '2026-01-01T07:00:00.000Z' }
const work = {
  id: 'internal', slug: 'editor', name: 'Editor', category: 'Design', kind: null,
  description: 'Reviewed text', websiteUrl: 'https://editor.example/path?utm_source=ref#section',
  previewImageUrl: 'https://example.org/photo?token=secret', builders: [], ...dates,
}
const member = {
  id: 'private', slug: 'studio', name: 'A & B', type: 'Person', claimStatus: 'unclaimed',
  websiteUrl: 'https://studio.example', githubUrl: 'https://github.com/studio',
  projects: [work], ...dates,
}
const nodes = graph => JSON.parse(serializeGraph(graph))['@graph']

test('preview graph follows its canonical without rewriting public evidence or subsequent production output', () => {
  const preview = 'https://building-pub-staging.example.workers.dev'
  const source = 'https://building.pub/source'
  const graph = projectGraph({ ...work, description: source, websiteUrl: source, builders: [member] })
  const [page, entity, crumb] = JSON.parse(serializeGraph(graph, preview))['@graph']
  assert.equal(page.url, preview + '/product/editor')
  assert.equal(page.mainEntity['@id'], entity['@id'])
  assert.equal(crumb.itemListElement[0].item, preview + '/directory')
  assert.equal(entity.creator[0]['@id'], preview + '/builder/studio#builder')
  assert.equal(entity.sameAs, source)
  assert.equal(entity.description, source)
  assert.equal(nodes(graph)[0].url, 'https://building.pub/product/editor')
})

test('only approved fields and recognized product types are represented', () => {
  for (const [kind, category, type] of [
    [null, 'Design', 'CreativeWork'], ['Web App', 'Web Apps', 'WebApplication'],
    [null, 'Mobile Apps', 'MobileApplication'], ['CLI', 'Developer Tools', 'SoftwareApplication'],
  ]) {
    const [page, entity, breadcrumb] = nodes(projectGraph({ ...work, kind, category, claimStatus: 'claimed', owner: 'private' }))
    assert.equal(entity['@type'], type)
    assert.equal(entity['@id'], 'https://building.pub/product/editor#project')
    assert.equal(entity.sameAs, 'https://editor.example/path')
    assert.equal(page.mainEntity['@id'], entity['@id'])
    assert.equal(page.datePublished, work.publishedAt)
    assert.equal(page.dateModified, work.updatedAt)
    assert.equal(breadcrumb.itemListElement[1].item, entity.url)
    assert.doesNotMatch(JSON.stringify(entity), /creator|claim|private|internal|token|image|utm|rating|reviewCount|datePublished/)
  }
})

test('only verified credits link identities in both directions, independently of ownership', () => {
  const [, project] = nodes(projectGraph({ ...work, builders: [member, member] }))
  assert.equal(project.creator.length, 1)
  for (const [type, expected] of [['Person', 'Person'], ['Team', 'Organization'], ['Company', 'Organization'], [null, 'Thing']]) {
    const [page, profile] = nodes(builderGraph({ ...member, type }))
    assert.equal(profile['@type'], expected)
    assert.equal(page['@type'], 'ProfilePage')
    assert.equal(profile['@id'], project.creator[0]['@id'])
    assert.equal(profile['@reverse'].creator[0]['@id'], project['@id'])
    assert.deepEqual(profile.sameAs, ['https://studio.example/', 'https://github.com/studio'])
    assert.doesNotMatch(JSON.stringify(profile), /private|internal|claim|email|jobTitle/)
  }
  assert.equal(builderGraph({ ...member, projects: [] }), null)
  assert.equal(projectGraph(null), null)
  assert.equal(builderGraph(null), null)
})

test('injected content cannot end an inline script or add arbitrary graph properties', () => {
  const attack = '</script><script>bad()</script><img src=x onerror=bad()>\u2028&'
  const encoded = serializeGraph({ '@context': 'https://schema.org', '@graph': [{ name: attack }] })
  assert.doesNotMatch(encoded, /[<>&\u2028\u2029]/u)
  assert.equal(JSON.parse(encoded)['@graph'][0].name, attack)
  const graph = projectGraph({ ...work, name: 'Safe ' + attack, description: 'private@inbox.example',
    tagline: 'Public tagline', websiteUrl: 'https://user:password@editor.example', reviewNote: 'private', creator: member })
  assert.doesNotMatch(serializeGraph(graph), /bad\(|inbox|private|creator|sameAs|password|reviewNote/)
  assert.equal(nodes(graph)[1].description, 'Public tagline')
  assert.equal(projectGraph({ ...work, slug: '../admin' }), null)
})

test('fixed lists use only visible rows, first occurrence and deterministic canonical identities', () => {
  const [site, home] = nodes(homeGraph())
  assert.equal(site['@type'], 'WebSite')
  assert.equal(home.isPartOf['@id'], site['@id'])
  for (const [kind, item] of [['builder', member], ['project', work]]) {
    const [page, list] = nodes(listGraph(kind, [item, item]))
    assert.equal(list['@type'], 'ItemList')
    assert.equal(page.mainEntity['@id'], list['@id'])
    assert.equal(list.itemListElement.length, 1)
    assert.equal(list.itemListElement[0].position, 1)
  }
  assert.equal(listGraph('project', []), null)
})
