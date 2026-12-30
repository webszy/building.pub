import { AttributionManager } from '~~/ads/client/attribution'
import type { Consent } from '~~/ads/shared/types'
import { ads, preferenceKey, preferences, restoreConsent, visibleProduct, withdrawalFailed } from '~/utils/site-ads'

export default defineNuxtPlugin((nuxtApp) => {
  const { ads: config, siteUrl } = useRuntimeConfig().public
  restoreConsent(config, useState<Consent>('consent-defaults').value)
  window.addEventListener('storage', (event) => {
    if (event.key === preferenceKey || event.key === null) restoreConsent(config)
  })
  if (!config.enabled || globalThis.navigator?.webdriver) return
  const production = config.production && !import.meta.dev && !import.meta.test && location.origin === siteUrl
  const attribution = new AttributionManager()
  const isSubmissionResult = () => /^\/submission-result(\/|$)/i.test(location.pathname)
  async function revoke(token: string) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await fetch('/api/ads/revoke', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }), keepalive: true, signal: AbortSignal.timeout(4000),
        })
        if (result.ok) { withdrawalFailed.value = false; return }
        if (result.status < 500 && result.status !== 429) break
      }
      catch { /* Temporary connection failure. */ }
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)))
    }
    withdrawalFailed.value = true
  }
  function updateAttribution() {
    if (!production) return
    if (preferences.value.advertising && config.xPixel?.pixelId && (config.capiEnabled || config.xPixel.enabled)) {
      if (!isSubmissionResult()) attribution.capture(location.search, true)
      return
    }
    const token = attribution.clear()
    if (token) void revoke(token)
  }
  updateAttribution()
  ads.init({
    ...config,
    production,
    consent: preferences.value,
  })

  let ready = false
  async function reportPage() {
    if (!ready) return
    await nextTick()
    const path = location.pathname
    if (document.visibilityState === 'hidden' || isSubmissionResult() || /^\/(admin|submissions|manage)(\/|$)/.test(path)) return
    // Only public route shapes enter analytics. Never copy search, login,
    // builder names, order parameters or user-supplied document titles.
    const product = /^\/product\/([\w-]+)\/?$/.exec(path)?.[1]
    if (product && visibleProduct.value !== product) return
    const safePath = product ? '/product/' + product
      : path.startsWith('/builder/') ? '/builder'
        : /^\/(?:admin\/)?[a-z-]*\/?$/.test(path) ? path : '/unknown'
    ads.pageView({ path: safePath, title: safePath === '/' ? 'Home' : safePath.slice(1) })
    if (product && visibleProduct.value === product) ads.track('view_product', { item_id: product })
  }

  watch(preferences, (consent) => {
    ads.setConsent(consent)
    updateAttribution()
    void reportPage()
  }, { flush: 'sync' })
  document.addEventListener?.('visibilitychange', () => { void reportPage() })
  watch(visibleProduct, () => { if (visibleProduct.value) void reportPage() })
  nuxtApp.hook('app:mounted', () => {
    ready = true
    void reportPage()
  })
  // A reused page component may not create a new Suspense boundary.
  useRouter().afterEach((to, from, failure) => {
    if (!failure) updateAttribution()
    if (!failure && to.path !== from.path) void reportPage()
  })
  nuxtApp.hook('page:finish', () => { void reportPage() })
})
