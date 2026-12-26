import { projectsForTab, type DiscoverFilters, type DiscoverTab } from '~/data/discover-feed'

const pageSize = 9

export function useDiscoverFeed() {
  const toast = useToast()
  const tab = ref<DiscoverTab>('for-you')
  const filters = ref<DiscoverFilters>({ category: '', stage: '' })
  const liked = reactive(new Set(['harbor-desk']))
  const hidden = reactive(new Set<string>())
  const limit = ref(pageSize)
  const loading = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  const matches = computed(() => projectsForTab(tab.value).filter(project =>
    !hidden.has(project.id)
    && (!filters.value.category || project.category === filters.value.category)
    && (!filters.value.stage || project.stage === filters.value.stage),
  ))
  const projects = computed(() => matches.value.slice(0, limit.value))
  const hasMore = computed(() => limit.value < matches.value.length)

  function resetPage() {
    clearTimeout(timer)
    loading.value = false
    limit.value = pageSize
  }

  watch([tab, filters], resetPage, { flush: 'sync' })
  onScopeDispose(() => clearTimeout(timer))

  function resetFilters() {
    filters.value = { category: '', stage: '' }
  }

  function loadMore() {
    if (loading.value || !hasMore.value) return
    loading.value = true
    // Simulate the latency of a page request without blocking the visible cards.
    timer = setTimeout(() => {
      limit.value += pageSize
      loading.value = false
    }, 400)
  }

  function toggleLike(id: string) {
    if (liked.has(id)) liked.delete(id)
    else liked.add(id)
  }

  function hide(id: string) {
    if (hidden.has(id)) return
    hidden.add(id)
    toast.add({
      title: 'Project hidden.',
      orientation: 'horizontal',
      color: 'neutral',
      actions: [{
        label: 'Undo',
        variant: 'outline',
        onClick: () => { hidden.delete(id) },
      }],
    })
  }

  return { tab, filters, resetFilters, projects, liked, toggleLike, hide, hasMore, loading, loadMore }
}
