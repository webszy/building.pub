import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { defaultTheme, resolveTheme, siteThemes, themeBootstrap, themeColor, themeKey } from '../shared/site-theme.ts'

const css = readFileSync(new URL('../app/assets/css/themes.css', import.meta.url), 'utf8')
const pageCss = readFileSync(new URL('../shared/page-background.css', import.meta.url), 'utf8')
const pageBackgrounds = {
  bloom: 'FCFAFB', breeze: 'F9FBFD', dew: 'F8FBFA', iris: 'FBFAFD',
  classic: 'FAFAFA', dark: '101010',
}

function page() {
  const meta = {}
  return {
    documentElement: { dataset: {} },
    createElement(tag) { assert.equal(tag, 'meta'); return meta },
    head: { append(tag) { assert.equal(tag, meta) } },
    meta,
  }
}

test('menu order and fallback keep existing preferences valid', () => {
  assert.deepEqual(siteThemes, ['bloom', 'breeze', 'dew', 'iris', 'classic', 'dark'])
  assert.equal(defaultTheme, 'bloom')
  assert.equal(themeKey, 'site-theme')
})

test('head script and hydrated state agree on the stored theme and migrate legacy values', () => {
  for (const stored of [null, 'light', 'unknown', '', ...siteThemes]) {
    const document = page()
    let saved = stored
    runInNewContext(themeBootstrap, {
      document,
      localStorage: {
        getItem(key) { assert.equal(key, themeKey); return stored },
        setItem(key, value) { assert.equal(key, themeKey); saved = value },
      },
    })
    const expected = siteThemes.includes(stored) ? stored : defaultTheme
    assert.equal(document.documentElement.dataset.theme, expected)
    assert.deepEqual(document.meta, { name: 'theme-color', content: themeColor(expected) })
    assert.equal(resolveTheme(stored), expected)
    assert.equal(saved, stored === null ? null : expected)
  }
})

test('blocked storage and failed migrations do not interrupt first paint', () => {
  for (const localStorage of [undefined, { getItem: () => 'light', setItem() { throw new Error('blocked') } }]) {
    const document = page()
    runInNewContext(themeBootstrap, { document, localStorage })
    assert.equal(document.documentElement.dataset.theme, defaultTheme)
  }
})

function luminance(hex) {
  const linear = hex.match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

for (const id of siteThemes) {
  test(id + ' palette has complete tokens and accessible text pairs', () => {
    const palette = css.split(`[data-theme="${id}"] {`)[1]?.split('}')[0]
    assert.ok(palette)
    const shared = css.split('}')[0]
    const block = shared.includes(`[data-theme="${id}"]`) ? shared + palette : palette
    const colors = Object.fromEntries([...block.matchAll(/--([\w-]+): #([\da-f]{6});/gi)].map(([, key, hex]) => [key, hex]))
    assert.equal('#' + colors.background, themeColor(id))
    const page = pageCss.split(`[data-theme="${id}"] {`)[1]?.split('}')[0] ?? ''
    colors.page = page.match(/--bp-page-bg: #([\da-f]{6});/i)?.[1] ?? colors.background
    assert.equal(colors.page, pageBackgrounds[id])
    for (const key of ['brand', 'border', 'highlight']) assert.ok(colors[key])
    if (id === 'dark') {
      for (const hex of Object.values(colors)) assert.equal(new Set(hex.match(/../g)).size, 1)
    }
    function check(fg, bg) {
      const a = luminance(colors[fg]) + 0.05
      const b = luminance(colors[bg]) + 0.05
      assert.ok(Math.max(a, b) / Math.min(a, b) >= 4.5, fg + ' on ' + bg)
    }
    for (const bg of ['background', 'card', 'hero', 'accent']) {
      for (const fg of ['foreground', 'muted-foreground', 'primary']) check(fg, bg)
    }
    check('primary-foreground', 'button')
    check('accent-foreground', 'accent')
    if (id !== 'dark' && id !== 'classic') {
      for (const bg of ['page', 'wash-mid', 'wash-end']) {
        for (const fg of ['foreground', 'muted-foreground', 'primary']) check(fg, bg)
      }
    }
  })
}
