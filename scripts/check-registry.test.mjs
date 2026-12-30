import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { validateRegistry } from './check-registry.mjs'

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'building-pub-registry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const dir of ['registry', 'docs', 'app/components/ui']) mkdirSync(path.join(root, dir), { recursive: true })
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies: { nuxt: '4.6.4' } }))
  writeFileSync(path.join(root, 'app/components/ui/Fixture.vue'), '<script setup lang="ts">defineProps<{ title: string }>()</script><template><p>{{ title }}</p></template>')
  writeFileSync(path.join(root, 'docs/fixture.md'), '# UiFixture\n`title`\n```vue\n<UiFixture title="Example" />\n```')
  const registry = { schemaVersion: 1, dependencies: { nuxt: '4.6.4' }, components: [{ name: 'UiFixture', category: 'ui', visibility: 'public', purpose: 'Fixture', keywords: ['fixture'], source: 'app/components/ui/Fixture.vue', docs: 'docs/fixture.md', props: [{ name: 'title', type: 'string', required: true, description: 'Title' }], slots: [], states: ['ready'] }] }
  const save = () => writeFileSync(path.join(root, 'registry/components.json'), JSON.stringify(registry))
  save()
  return { root, registry, save }
}

test('project registry covers all existing and new components', () => {
  assert.equal(validateRegistry().components, 35)
})

test('Nuxt repeated directory prefixes and underscore component names are recognized', (t) => {
  for (const filename of ['UiFixture.vue', 'ui_fixture.vue']) {
    const { root, registry, save } = fixture(t)
    const original = path.join(root, 'app/components/ui/Fixture.vue')
    const updated = path.join(root, 'app/components/ui', filename)
    writeFileSync(updated, '<script setup lang="ts">defineProps<{ title: string }>()</script><template><p>{{ title }}</p></template>')
    rmSync(original)
    registry.components[0].source = `app/components/ui/${filename}`
    save()
    assert.equal(validateRegistry(root).components, 1)
  }
})

test('missing source/documentation fails validation', (t) => {
  for (const field of ['source', 'docs']) {
    const { root, registry, save } = fixture(t)
    registry.components[0][field] = field === 'source' ? 'missing.vue' : 'missing.md'
    save()
    assert.throws(() => validateRegistry(root), /Missing or unsafe path/)
  }
})

test('paths cannot escape the repository, including symlinks', (t) => {
  const { root, registry, save } = fixture(t)
  registry.components[0].docs = '../outside.md'
  save()
  assert.throws(() => validateRegistry(root), /Missing or unsafe path/)
  symlinkSync(import.meta.filename, path.join(root, 'docs/outside.md'))
  registry.components[0].docs = 'docs/outside.md'
  save()
  assert.throws(() => validateRegistry(root), /Path escapes repository/)
})

test('duplicate names and stale prop metadata fail validation', (t) => {
  const { root, registry, save } = fixture(t)
  registry.components.push({ ...registry.components[0] })
  save()
  assert.throws(() => validateRegistry(root), /Duplicate or missing component name/)
  registry.components.pop()
  registry.components[0].props = []
  save()
  assert.throws(() => validateRegistry(root), /Prop metadata mismatch/)
})

test('undocumented components and stale dependency versions fail validation', (t) => {
  const { root, registry, save } = fixture(t)
  registry.dependencies.nuxt = '4.5.2'
  save()
  assert.throws(() => validateRegistry(root), /Stale dependency metadata/)
  registry.dependencies.nuxt = '4.6.4'
  save()
  writeFileSync(path.join(root, 'app/components/ui/Unregistered.vue'), '<template><div /></template>')
  assert.throws(() => validateRegistry(root), /Unregistered component/)
})

test('incorrect auto-import names and slot metadata fail validation', (t) => {
  const { root, registry, save } = fixture(t)
  registry.components[0].name = 'Fixture'
  save()
  assert.throws(() => validateRegistry(root), /Auto-import name mismatch/)
  registry.components[0].name = 'UiFixture'
  registry.components[0].slots = [{ name: 'invented', scope: '{}', description: 'Not real' }]
  save()
  assert.throws(() => validateRegistry(root), /Slot metadata mismatch/)
})
