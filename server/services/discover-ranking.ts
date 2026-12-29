import type { DiscoverTab } from '../../shared/discover'

interface Candidate {
  id: string
  builderId: string | null
  published: number
  impressions: number
}

// Mix the low bits too, so sequential catalog IDs don't remain adjacent.
function tie(key: string) {
  let value = 2166136261
  for (const char of key) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b)
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35)
  return (value ^ (value >>> 16)) >>> 0
}

export function rankDiscover(candidates: Candidate[], seed: string, size: number, authorLimit: number, tab: DiscoverTab = 'for-you') {
  const rows = candidates.map(row => ({ ...row, stable: tie(row.id), random: tie(seed + ':' + row.id) }))
  const byId = (a: Candidate, b: Candidate) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  const orders = {
    A: [...rows].sort((a, b) => b.published - a.published || a.stable - b.stable || byId(a, b)),
    B: rows.sort((a, b) => a.impressions - b.impressions || a.random - b.random || byId(a, b)),
  }
  const selected = new Set<string>()
  const authors = new Map<string, number>()
  const picks: { id: string, source: 'A' | 'B', relaxed: boolean }[] = []
  for (const relaxed of [false, true]) {
    while (picks.length < size) {
      const useLow = tab === 'hidden-gems' || (tab !== 'new' && picks.length % 2 === 1)
      const source = useLow ? 'B' : 'A'
      // Both queues contain exactly the same candidates. Exhaustion applies to both.
      const next = orders[source].find(row => !selected.has(row.id)
        && (relaxed || !row.builderId || (authors.get(row.builderId) ?? 0) < authorLimit))
      if (!next) break
      selected.add(next.id)
      if (next.builderId) authors.set(next.builderId, (authors.get(next.builderId) ?? 0) + 1)
      picks.push({ id: next.id, source, relaxed })
    }
  }
  return picks
}
