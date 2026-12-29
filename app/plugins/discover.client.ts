import { preferences } from '~/utils/site-ads'
import { batchSize } from '~~/shared/discover'

const key = 'building.pub:discover:session'
const lifetime = 30 * 60 * 1000

interface Session {
  id: string
  expires: number
  seen: string[]
}

function session(): Session {
  const stored = JSON.parse(sessionStorage.getItem(key) || 'null')
  return stored && stored.expires > Date.now() && Array.isArray(stored.seen)
    ? stored : { id: crypto.randomUUID(), expires: Date.now() + lifetime, seen: [] }
}

export default defineNuxtPlugin(() => {
  const pending = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(() => preferences.value.analytics, (allowed) => {
    if (allowed) return
    pending.clear()
    clearTimeout(timer)
    timer = undefined
    try { sessionStorage.removeItem(key) } catch { /* Storage is disabled. */ }
  }, { immediate: true, flush: 'sync' })

  function flush() {
    timer = undefined
    const ids = [...pending]
    pending.clear()
    if (!preferences.value.analytics || navigator.webdriver) return
    try {
      const current = session()
      const fresh = ids.filter(id => !current.seen.includes(id))
      if (!fresh.length) return
      current.seen.push(...fresh)
      sessionStorage.setItem(key, JSON.stringify(current))
      for (let i = 0; i < fresh.length; i += batchSize) {
        void $fetch('/api/discover/impressions', {
          method: 'POST', retry: 0, keepalive: true,
          body: { analytics: true, session: current.id, ids: fresh.slice(i, i + batchSize) },
        }).catch(() => { /* Best effort only. */ })
      }
    } catch { /* No tracking without session storage. */ }
  }
  return {
    provide: {
      recordActivity(action: { id: string, kind: string, resource: string, source: string, via?: string }) {
        if (!preferences.value.analytics || navigator.webdriver || document.visibilityState !== 'visible') return
        try {
          const current = session()
          sessionStorage.setItem(key, JSON.stringify(current))
          void $fetch('/api/discover/activity', {
            method: 'POST', retry: 0, keepalive: true,
            body: { ...action, analytics: true, session: current.id },
          }).catch(() => { /* Never delay navigation for metrics. */ })
        } catch { /* Storage unavailable. */ }
      },
      discoverSeen(id: string) {
        pending.add(id)
        timer ??= setTimeout(flush, 300)
      },
    },
  }
})
