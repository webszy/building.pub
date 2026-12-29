import { preferences } from '~/utils/site-ads'
import { observeImpression } from '~/utils/discover-visibility'

export function useDiscoverImpressions(card: Ref<HTMLElement | null>, id: string) {
  const route = useRoute()
  const nuxt = useNuxtApp()
  if (import.meta.server || import.meta.test || navigator.webdriver || typeof IntersectionObserver === 'undefined') return
  watchEffect((cleanup) => {
    if (!card.value || !preferences.value.analytics || !['/', '/discover'].includes(route.path)) return
    cleanup(observeImpression(card.value, () => nuxt.$discoverSeen(id)))
  }, { flush: 'post' })
}
