import { useAuth } from '@clerk/nuxt/composables'
import { maxExclusions, projectIdPattern, type DiscoverFilters, type DiscoverProject, type DiscoverTab } from '~~/shared/discover'

interface Round {
  seed: string
  cards: DiscoverProject[]
  more: boolean
  loaded: boolean
  failed: boolean
  top: number
}
type Highlights = Awaited<ReturnType<typeof import('~~/server/services/discover').discover>>['highlights']

export function useDiscoverFeed(home = false) {
  const requestFetch = useRequestFetch()
  const hydrating = useNuxtApp().isHydrating
  const toast = useToast()
  const auth = import.meta.client && useRuntimeConfig().public.clerkConfigured ? useAuth() : null
  const owner = computed(() => auth && !auth.isLoaded.value ? '' : auth?.userId.value || 'guest')
  const page = ref<HTMLElement | null>(null)
  const scrollArea = () => page.value?.closest('.overflow-y-auto')
  const prefix = home ? 'discover-home' : 'discover'
  const tab = useState<DiscoverTab>(prefix + ':tab', () => 'for-you')
  const filters = useState<DiscoverFilters>(prefix + ':filters', () => ({ category: '', stage: '' }))
  const key = computed(() => [tab.value, filters.value.category, filters.value.stage].join(':'))
  const rounds = useState<Record<string, Round>>(prefix + ':rounds', () => ({}))
  const highlights = useState<Highlights>('discover:highlights', () => null)
  const hidden = useState<string[]>('discover:hidden', () => [])
  const account = useState(prefix + ':owner', () => '')
  const loading = ref(false)
  const round = computed(() => rounds.value[key.value])
  const error = computed(() => !!round.value?.failed)
  const visible = (id: string) => !hidden.value.includes(id)
  const projects = computed(() => round.value?.cards.filter(card => visible(card.id)) ?? [])
  const hasMore = computed(() => !!round.value?.more && !error.value)
  const homeBuilders = computed(() => highlights.value?.builders.filter(row => visible(row.tool.id)) ?? [])
  const recentlyAdded = computed(() => highlights.value?.recent.filter(row => visible(row.id)) ?? [])
  let request: AbortController | undefined

  async function loadMore(revalidate = false) {
    const target = round.value
    if (loading.value || !target || (!target.more && !revalidate)) return
    // Rebuild the visible round with its original seed and depth. Don't append
    // fresh results to cached cards that may no longer be public.
    const cards = revalidate ? [] : [...target.cards]
    const depth = Math.min(target.cards.length, maxExclusions)
    const exclude = new Set([...cards.map(card => card.id), ...hidden.value])
    const refreshHome = home && (revalidate || !highlights.value)
    const controller = new AbortController()
    request = controller
    loading.value = true
    target.failed = false
    try {
      const options = { signal: controller.signal, retry: 0 }
      // Category shortcuts affect only the grid, never the home highlights.
      if (refreshHome && filters.value.category) {
        const result = await requestFetch('/api/discover', { ...options, query: { seed: target.seed, home: '1' } })
        if (controller.signal.aborted || target !== round.value) return
        if (!result.success) throw new Error('Highlights unavailable')
        highlights.value = result.data.highlights
      }
      do {
        const response = await requestFetch('/api/discover', {
          ...options,
          query: {
            seed: target.seed, tab: tab.value,
            category: filters.value.category || undefined, stage: filters.value.stage || undefined,
            exclude: exclude.size ? [...exclude].slice(0, maxExclusions).join(',') : undefined,
            home: refreshHome && !cards.length && !filters.value.category ? '1' : undefined,
          },
        })
        if (controller.signal.aborted || target !== round.value) return
        if (!response.success) throw new Error('Discover unavailable')
        const data = response.data
        if (data.highlights) highlights.value = data.highlights
        const fresh = data.projects.filter(card => !exclude.has(card.id))
        for (const card of fresh) exclude.add(card.id)
        cards.push(...fresh)
        target.more = data.hasMore && fresh.length > 0
      } while (revalidate && target.more && cards.length < depth)
      target.cards = cards
      target.loaded = true
    } catch {
      if (controller.signal.aborted || target !== round.value) return
      if (revalidate) {
        target.cards = []
        target.more = true
        target.loaded = false
        if (home) highlights.value = null
      }
      target.failed = true
    } finally {
      if (request === controller) loading.value = false
    }
  }

  function openRound(revalidate = false) {
    request?.abort()
    loading.value = false
    rounds.value[key.value] ??= {
      seed: crypto.randomUUID(), cards: [], more: true, loaded: false, failed: false, top: 0,
    }
    if (revalidate && round.value?.loaded) return loadMore(true)
    if (error.value && !revalidate) return
    if (!round.value?.loaded || (!projects.value.length && hasMore.value)) return loadMore()
  }

  const storageKey = () => 'building.pub:discover:hidden:' + owner.value
  function readHidden() {
    if (!owner.value) return
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey()) || '[]')
      hidden.value = Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && projectIdPattern.test(id)) : []
    } catch { /* Keep the in-memory choice when storage is unavailable. */ }
  }
  function persist() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(hidden.value))
      return true
    } catch { return false }
  }
  function hide(id: string) {
    if (!owner.value || !visible(id)) return
    const current = owner.value
    hidden.value.push(id)
    toast.add({
      title: persist() ? 'Hidden in this browser.' : 'Hidden for this visit.',
      orientation: 'horizontal', color: 'neutral',
      actions: [{
        label: 'Undo', variant: 'outline',
        onClick: () => {
          if (owner.value !== current) return
          hidden.value = hidden.value.filter(item => item !== id)
          persist()
        },
      }],
    })
  }
  function resetFilters() {
    filters.value = { category: '', stage: '' }
  }

  function remember() {
    if (round.value) round.value.top = scrollArea()?.scrollTop ?? 0
  }
  function restore() {
    const target = round.value
    requestAnimationFrame(() => {
      if (target && target === round.value) scrollArea()?.scrollTo({ top: target.top })
    })
  }
  function switchOwner(revalidate = false) {
    if (owner.value && account.value && account.value !== owner.value) {
      rounds.value = {}
      hidden.value = []
      if (home) highlights.value = null
    }
    if (owner.value) account.value = owner.value
    readHidden()
    void openRound(revalidate)
    restore()
  }
  function syncHidden(event: StorageEvent) {
    if (event.key === storageKey() || event.key === null) readHidden()
  }
  function resume() {
    if (document.visibilityState === 'visible') void openRound(true)
  }
  onServerPrefetch(() => openRound())
  onMounted(() => {
    switchOwner(!hydrating)
    window.addEventListener('storage', syncHidden)
    document.addEventListener('visibilitychange', resume)
  })
  watch(owner, () => switchOwner(true))
  watch(key, (_, previous) => {
    const last = rounds.value[previous]
    if (last) last.top = scrollArea()?.scrollTop ?? 0
    void openRound(true)
    if (!home) restore()
  }, { flush: 'sync' })
  onBeforeRouteLeave(remember)
  onBeforeUnmount(() => {
    request?.abort()
    window.removeEventListener('storage', syncHidden)
    document.removeEventListener('visibilitychange', resume)
  })
  return { page, tab, filters, resetFilters, projects, hide, hasMore, loading, loadMore, error, homeBuilders, recentlyAdded }
}
