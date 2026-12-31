import assert from 'node:assert/strict'
import { test } from 'node:test'
import { builderCover } from '../app/data/builders.ts'
import { placeCards } from '../app/utils/builder-masonry.ts'

test('the fourth card follows the shortest of the 1, 5 and 3 project cards', () => {
  const { cards, height } = placeCards([318, 536, 427, 482, 373, 318], 1086, 3, 20)
  assert.deepEqual(cards.map(item => item.column), [0, 1, 2, 0, 2, 1])
  assert.deepEqual(cards.map(item => item.top), [0, 0, 0, 338, 447, 556])
  assert.equal(height, 874)
})

test('expansion and collapse preserve exact gaps at fractional widths', () => {
  for (const [columns, width, gap] of [[1, 342, 18], [2, 704, 18], [3, 1085.56, 20]]) {
    for (const height of [596, 705, 596]) {
      const heights = [height, 536, 482, 482, 427, 451, 373, 318, 318]
      const layout = placeCards(heights, width, columns, gap)
      const end = Array(columns).fill(0)
      layout.cards.forEach(({ left, top, column }, i) => {
        assert.equal(top, end[column])
        assert.equal(top, Math.min(...end))
        assert.ok(left >= 0 && left + layout.cardWidth <= width + 0.001)
        end[column] = top + heights[i] + gap
      })
      assert.equal(layout.height, Math.max(...end) - gap)
    }
  }
})

test('sparse lists have no trailing space or extra width', () => {
  assert.equal(placeCards([], 1090, 3, 20).height, 0)
  const one = placeCards([318], 1090, 3, 20)
  assert.equal(one.cardWidth, 350)
  assert.equal(one.height, 318)
  assert.equal(placeCards([300, 412], 1090, 3, 20).height, 412)
})

test('equal columns break ties leftward, reflow follows measured heights', () => {
  assert.deepEqual(placeCards([400, 400, 500, 600, 250], 720, 2, 18).cards.map(c => c.column), [0, 1, 0, 1, 0])
  assert.deepEqual(placeCards([850, 200, 500, 250], 720, 2, 18).cards.map(c => c.column), [0, 1, 1, 1])
})

test('all nine cover choices are deterministic across reordering', () => {
  const slugs = Array.from({ length: 18 }, (_, i) => 'maker-' + i)
  const covers = slugs.map(builderCover)
  assert.equal(new Set(covers).size, 9)
  assert.deepEqual(slugs.reverse().map(builderCover), covers.reverse())
})
