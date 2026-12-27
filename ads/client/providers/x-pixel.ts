import { xEvent } from '../../shared/events'
import { validField } from '../../shared/attribution'
import type { AdsConfig, EventName, Provider } from '../../shared/types'
import { loadScript } from './script'

interface Twq {
  (...args: unknown[]): void
  exe?: (...args: unknown[]) => void
  queue: IArguments[]
  version: string
}

// Unlike gtag, uwt.js reads the live URL itself. Don't run it on arbitrary
// query strings (draft URLs, searches, OAuth payloads) or hash routes.
function safeUrl(value: string) {
  const url = new URL(value)
  if (url.hash) return false
  for (const [key, value] of url.searchParams) {
    if (validField(key, value)) continue
    if (key === 'order' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) continue
    return false
  }
  return /^\/[\w/-]*$/.test(url.pathname)
}

function safeContext() {
  return safeUrl(location.href) && (!document.referrer || safeUrl(document.referrer))
}

export function xPixel(config: AdsConfig['xPixel'], paired = false): Provider {
  const id = config?.pixelId.trim() ?? ''
  const target = window as Window & { twq?: Twq }
  let configured = false
  let basePath = ''
  function configure() {
    if (!configured) {
      target.twq!('config', id)
      configured = true
      basePath = location.pathname
    }
  }
  function mappedId(name: EventName) {
    return xEvent(id, config?.events[name])?.tag
  }
  function send(name: EventName, params: object) {
    const eventId = mappedId(name)
    if (!eventId || !safeContext()) return false
    configure()
    target.twq!('event', eventId, params)
    return true
  }
  return {
    name: 'x-pixel',
    enabled: !!config?.enabled && /^[a-z0-9]+$/i.test(id),
    purpose: 'advertising',
    accepts(event) {
      if (paired && (event.name === 'sign_up' || event.name === 'begin_checkout' || event.name === 'submit_product')
        && !event.params?.conversion_id) return false
      return (event.name === 'page_view' || !!mappedId(event.name)) && safeContext()
    },
    async init() {
      if (!target.twq) {
        const stub: Twq = function () {
          // Match the official Pixel bootstrap's Arguments queue.
          // eslint-disable-next-line prefer-rest-params
          const args = arguments
          if (stub.exe) stub.exe.apply(stub, Array.from(args))
          else stub.queue.push(args)
        }
        stub.queue = []
        stub.version = '1.1'
        target.twq = stub
      }
      await loadScript('https://static.ads-twitter.com/uwt.js',
        'script[src*="static.ads-twitter.com/uwt.js"]', () => !!target.twq?.exe)
      if (!target.twq?.exe) throw new Error('Pixel blocked')
    },
    setConsent(granted) {
      // No config or event calls during loading or following withdrawal.
      if (!granted) basePath = ''
    },
    pageView({ path }) {
      // The base tag already records the first eligible document visit.
      if (!safeContext() || path !== location.pathname) return false
      configure()
      if (basePath === path) { basePath = ''; return true }
      return send('page_view', {})
    },
    track(event) {
      if (event.name === 'purchase') {
        const { transaction_id, value, currency } = event.params
        return send(event.name, { conversion_id: transaction_id, ...(value !== undefined && { value, currency }) })
      }
      const extra = event.params && 'conversion_id' in event.params && event.params.conversion_id
        ? { conversion_id: event.params.conversion_id } : {}
      if (event.name === 'view_product' || event.name === 'begin_checkout') {
        return send(event.name, { ...extra, contents: [{ content_id: event.params.item_id }] })
      }
      return send(event.name, extra)
    },
  }
}
