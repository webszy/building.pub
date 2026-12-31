// Items remain in directory order. Equal column heights favor the leftmost column.
export function placeCards(heights: number[], width: number, columns: number, gap: number) {
  if (!Number.isInteger(columns) || columns < 1 || !Number.isFinite(width)
    || !Number.isFinite(gap) || gap < 0 || width <= gap * (columns - 1)) {
    throw new RangeError('Invalid masonry geometry')
  }

  const ends: number[] = Array(columns).fill(0)
  const step = (width + gap) / columns
  const cards = heights.map((height) => {
    if (!Number.isFinite(height) || height < 0) throw new RangeError('Invalid height')
    const top = Math.min(...ends)
    const column = ends.indexOf(top)
    ends[column] = top + height + gap
    return { left: column * step, top, column }
  })
  return { cards, cardWidth: step - gap, height: Math.max(0, Math.max(...ends) - gap) }
}

export function observeBuilderCards(list: HTMLElement) {
  if (typeof ResizeObserver === 'undefined') return
  const items = Array.from(list.children) as HTMLElement[]
  let lastWidth = 0

  function layout() {
    const width = list.getBoundingClientRect().width
    if (!width) return
    lastWidth = width

    // The container query gives both the SSR grid and the enhanced items the same width.
    const style = getComputedStyle(list)
    const columns = Number(style.getPropertyValue('--columns'))
    if (columns <= 1) {
      if (list.hasAttribute('data-masonry')) {
        list.removeAttribute('data-masonry')
        list.style.removeProperty('height')
        for (const item of items) {
          item.style.removeProperty('top')
          item.style.removeProperty('left')
        }
      }
      return
    }

    const heights = items.map(item => item.getBoundingClientRect().height)
    const { cards, height } = placeCards(heights, width, columns, parseFloat(style.columnGap))
    list.setAttribute('data-masonry', '')
    list.style.height = `${height}px`
    cards.forEach(({ left, top }, index) => {
      const item = items[index]!
      item.style.left = `${left}px`
      item.style.top = `${top}px`
    })
  }

  const observer = new ResizeObserver((entries) => {
    // Ignore changes to the list's height caused by the previous layout pass.
    if (entries.some(entry => entry.target !== list || entry.contentRect.width !== lastWidth)) layout()
  })
  layout()
  observer.observe(list)
  for (const item of items) observer.observe(item, { box: 'border-box' })
  return () => observer.disconnect()
}
