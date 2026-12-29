import type { AdsConfig, Provider } from '../../shared/types'
import { loadScript } from './script'

type GoogleWindow = Window & {
  dataLayer?: unknown[]
  gtag?: (...args: unknown[]) => void
  google_tag_manager?: Record<string, unknown>
}

function referrer() {
  try {
    const url = new URL(document.referrer)
    return /^https?:$/.test(url.protocol) ? url.origin : ''
  }
  catch { return '' }
}

export function ga4(config: AdsConfig['ga4']): Provider {
  const id = config?.measurementId.trim() ?? ''
  const target = window as GoogleWindow
  let configured = false
  let previous = ''
  let page = {}
  const consent = (allowed: boolean) => ({
    analytics_storage: allowed ? 'granted' : 'denied',
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  })
  function send(name: string, params: object) {
    target.gtag!('event', name, { ...page, ...params, send_to: id })
    return true
  }
  return {
    name: 'ga4',
    enabled: !!config?.enabled && /^G-[A-Z0-9]+$/i.test(id),
    purpose: 'analytics',
    async init() {
      target.dataLayer ??= []
      target.gtag ??= function () {
        // gtag.js consumes Arguments objects, not arrays.
        // eslint-disable-next-line prefer-rest-params
        target.dataLayer!.push(arguments)
      }
      await loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`,
        'script[src*="googletagmanager.com/gtag/js"]', () => !!target.google_tag_manager)
    },
    setConsent(granted) {
      Reflect.set(target, `ga-disable-${id}`, !granted)
      if (configured) {
        target.gtag!('consent', 'update', consent(granted))
        if (!granted) { previous = ''; page = {} }
        return
      }
      if (!granted) return
      const tag = target.gtag!
      previous = referrer()
      tag('consent', 'default', consent(true))
      tag('set', 'send_page_view', false)
      tag('js', new Date())
      page = { page_location: location.origin + '/', page_title: '', page_referrer: previous }
      tag('config', id, {
        ...page,
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      })
      configured = true
    },
    pageView({ path, title }) {
      const url = location.origin + path
      page = { page_path: path, page_location: url, page_title: title, page_referrer: previous }
      target.gtag!('set', page)
      send('page_view', {})
      previous = url
      return true
    },
    track(event) {
      switch (event.name) {
        case 'view_product':
        case 'begin_checkout':
          return send(event.name === 'view_product' ? 'view_item' : event.name, { items: [{ item_id: event.params.item_id }] })
        case 'project_card_click':
        case 'builder_view':
        case 'outbound_click':
          return send(event.name, { item_id: event.params.item_id })
        case 'login':
        case 'sign_up':
          return send(event.name, { method: event.params.method })
        case 'purchase': {
          const { transaction_id, value, currency } = event.params
          return send(event.name, { transaction_id, ...(value !== undefined && { value, currency }) })
        }
        case 'submit_product':
          return send(event.name, {})
      }
    },
  }
}
