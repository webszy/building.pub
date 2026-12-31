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

// Each public builder gets one turn per cycle, regardless of portfolio size.
// The input is newest first, so a cover is the only reason to prefer an older work.
export function selectHomeBuilders(newest: (Candidate & { hasCover: number })[], utcDay: number) {
  const groups = new Map<string, { id: string, order: number, impressions: number, works: typeof newest }>()
  for (const work of newest) {
    const id = work.builderId
    if (!id) continue
    const group = groups.get(id)
    if (group) {
      group.impressions += work.impressions
      group.works.push(work)
    } else {
      groups.set(id, { id, order: tie(id), impressions: work.impressions, works: [work] })
    }
  }
  const rotation = [...groups.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  if (!rotation.length) return []
  const start = utcDay % rotation.length
  const featured = rotation[start]!
  const others = [...rotation.slice(start + 1), ...rotation.slice(0, start)]
  // Lower exposure wins the remaining slots. Ties follow today's rotation.
  others.sort((a, b) => a.impressions - b.impressions)
  return [featured, ...others.slice(0, 5)].map(({ id, works }) => {
    const feature = works.find(work => work.hasCover) ?? works[0]!
    return { id, projectIds: [feature, ...works.filter(work => work !== feature).slice(0, 2)].map(work => work.id) }
  })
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
