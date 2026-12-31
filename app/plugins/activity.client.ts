import { activeDetail, ads, preferences } from '~/utils/site-ads'
import { publicPageKinds } from '~~/shared/discover'

export default defineNuxtPlugin((app) => {
  if (navigator.webdriver || import.meta.test) return
  const router = useRouter()
  let previous: typeof activeDetail.value
  let source = 'direct'
  let search = ''
  let lastView = ''
  let mounted = false

  function view() {
    if (!preferences.value.analytics || document.visibilityState !== 'visible') return
    const path = location.pathname.replace(/\/$/, '') || '/'
    if (lastView === path) return
    const page = publicPageKinds.find(kind => path === (kind === 'home' ? '/' : '/' + kind))
    if (page) {
      lastView = path
      app.$recordActivity({ id: crypto.randomUUID(), kind: 'page_view', resource: page, source: 'direct' })
      return
    }
    const detail = activeDetail.value
    if (!detail || path !== '/' + (detail.kind === 'project' ? 'product' : 'builder') + '/' + detail.slug) return
    lastView = path
    app.$recordActivity({ id: crypto.randomUUID(), kind: detail.kind + '_view', resource: detail.id, source, via: previous?.id })
    if (detail.kind === 'builder') ads.track('builder_view', { item_id: detail.id })
  }
  router.afterEach((to, from, failure) => {
    if (failure || to.path === from.path) return
    lastView = ''
    previous = preferences.value.analytics ? activeDetail.value : undefined
    source = !from.matched.length || !preferences.value.analytics ? 'direct' : search && to.path === '/product/' + search ? 'search'
      : previous?.kind ?? ({ '/discover': 'discover', '/directory': 'directory', '/': 'home' }[from.path] ?? 'direct')
    search = ''
    if (mounted) void nextTick(view)
  })
  app.hook('app:mounted', () => {
    mounted = true
    watch(activeDetail, view, { immediate: true, flush: 'post' })
    watch(() => preferences.value.analytics, (consent) => {
      if (consent) view()
      else {
        previous = undefined
        source = 'direct'
        search = ''
      }
    })
    document.addEventListener('visibilitychange', view)
    document.addEventListener('click', (event) => {
      if (!event.isTrusted || document.visibilityState !== 'visible' || !(event.target instanceof Element)) return
      const element = event.target.closest<HTMLElement>('[data-search-project],[data-discover-card],[data-outbound]')
      if (!element) return
      const { searchProject, discoverCard, outbound, slug } = element.dataset
      if (searchProject && preferences.value.analytics) search = searchProject
      if (discoverCard && location.pathname === '/discover') {
        app.$recordActivity({ id: crypto.randomUUID(), kind: 'project_card_click', resource: discoverCard, source: 'discover' })
        ads.track('project_card_click', { item_id: discoverCard })
      }
      if (outbound && slug) {
        app.$recordActivity({ id: crypto.randomUUID(), kind: 'outbound_click', resource: outbound,
          source: location.pathname === '/directory' ? 'directory' : 'project' })
        ads.track('outbound_click', { item_id: slug })
      }
    }, true)
  })
})
