import { fresh } from '../shared/events'
import type { AdsConfig, AdsEvent, Consent, Conversion, Events, PageView, Provider } from '../shared/types'
import { ga4 } from './providers/ga4'
import { xPixel } from './providers/x-pixel'

interface Channel {
  provider: Provider
  state: 'idle' | 'loading' | 'ready' | 'failed'
  granted: boolean
  pending: AdsEvent[]
  lastPath?: string
  lastProduct?: string
  recent: [string, number][]
}

const queueLimit = 50
const recentLimit = 100

function storageKey(channel: Channel) {
  return 'ads:orders:' + channel.provider.name
}

function recentConversions(channel: Channel) {
  const recent = new Map(channel.recent)
  const now = Date.now()
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(channel)) || '[]')
    if (Array.isArray(saved)) {
      for (const item of saved.slice(-recentLimit)) {
        if (Array.isArray(item) && typeof item[0] === 'string' && Number.isFinite(item[1])) recent.set(item[0], item[1])
      }
    }
  }
  catch { /* Browser storage may be unavailable. */ }
  for (const [id, expires] of recent) {
    if (expires <= now) recent.delete(id)
  }
  return recent
}

export class AdsManager {
  private channels: Channel[] = []
  private config?: AdsConfig

  init(config: AdsConfig, providers?: Provider[]) {
    if (this.config || typeof window === 'undefined' || typeof document === 'undefined') return
    this.config = config
    if (!config.enabled) return
    for (const provider of providers ?? [ga4(config.ga4), xPixel(config.xPixel, config.capiEnabled)]) {
      if (!provider.enabled) {
        this.log(provider, 'disabled or missing ID')
        continue
      }
      this.channels.push({ provider, state: 'idle', granted: false, pending: [], recent: [] })
    }
    this.setConsent(config.consent ?? {})
  }

  setConsent(consent: Partial<Consent>) {
    for (const channel of this.channels) {
      const { provider } = channel
      const granted = consent[provider.purpose] === true
      if (channel.granted === granted) continue
      channel.granted = granted
      if (!granted) {
        channel.pending.length = 0
        channel.lastPath = undefined
        channel.lastProduct = undefined
        channel.recent = []
        if (this.config?.production) {
          try { localStorage.removeItem(storageKey(channel)) }
          catch { /* Storage blocked. */ }
        }
      }
      if (channel.state === 'ready') {
        try { provider.setConsent(granted) }
        catch { this.fail(channel) }
      }
    }
  }

  pageView({ path, title }: PageView) {
    const clean = path.split(/[?#]/, 1)[0]
    if (!clean || !/^\/(?!\/)/.test(clean) || /@|%40|\\/i.test(clean)) return
    this.dispatch({ name: 'page_view', params: { path: clean, title } })
  }

  track<K extends Conversion>(name: K, ...args: undefined extends Events[K] ? [Events[K]?] : [Events[K]]) {
    this.dispatch({ name, params: args[0] } as AdsEvent)
  }

  private dispatch(event: AdsEvent) {
    for (const channel of this.channels) {
      const { provider } = channel
      const routes = this.config?.routes
      if (routes && (provider.name === 'ga4' || provider.name === 'x-pixel') && !routes[provider.name].includes(event.name)) continue
      if (!channel.granted) { this.log(provider, 'denied', event.name); continue }
      if (channel.state === 'failed') { this.log(provider, 'unavailable', event); continue }
      try {
        if (provider.accepts && !provider.accepts(event)) {
          this.log(provider, 'skipped', event)
          continue
        }
      }
      catch { this.log(provider, 'filter failed', event.name); continue }
      if (event.name === 'page_view') {
        if (channel.lastPath === event.params.path) continue
        channel.lastPath = event.params.path
        channel.lastProduct = undefined
      }
      if (event.name === 'view_product') {
        if (channel.lastProduct === event.params.item_id) continue
        channel.lastProduct = event.params.item_id
      }
      if (!this.config?.production) { this.log(provider, 'dry run', event); continue }
      if (channel.state === 'ready') this.send(channel, event)
      else {
        if (channel.pending.length === queueLimit) {
          this.log(provider, 'dropped', channel.pending.shift())
        }
        channel.pending.push(event)
        this.log(provider, 'queued', event)
        if (channel.state === 'idle') void this.start(channel)
      }
    }
  }

  private async start(channel: Channel) {
    channel.state = 'loading'
    try {
      await channel.provider.init()
      channel.state = 'ready'
      channel.provider.setConsent(channel.granted)
      for (const event of channel.pending.splice(0)) this.send(channel, event)
    }
    catch { this.fail(channel) }
  }

  private fail(channel: Channel) {
    channel.state = 'failed'
    channel.pending.length = 0
    this.log(channel.provider, 'initialization or consent failed')
  }

  private send(channel: Channel, event: AdsEvent) {
    if (!channel.granted) return
    const { provider } = channel
    try {
      if (event.params && 'conversion_time' in event.params && event.params.conversion_time && !fresh(event.params.conversion_time)) {
        this.log(provider, 'expired', event.name)
        return
      }
      const id = event.name === 'purchase' ? event.params.transaction_id
        : event.params && 'conversion_id' in event.params ? event.params.conversion_id : undefined
      if (id) {
        const ids = recentConversions(channel)
        if (ids.has(id)) { this.log(provider, 'duplicate', event.name); return }
        channel.recent = [...ids].slice(1 - recentLimit)
      }
      const sent = event.name === 'page_view' ? provider.pageView(event.params) : provider.track(event)
      if (sent && id) {
        channel.recent.push([id, Date.now() + 86400000])
        try { localStorage.setItem(storageKey(channel), JSON.stringify(channel.recent)) }
        catch { /* Retain the in-memory guard. */ }
      }
      this.log(provider, sent ? 'dispatched' : 'skipped', event)
    }
    catch { this.log(provider, 'dispatch failed', event.name) }
  }

  private log(provider: Provider, status: string, event?: AdsEvent | string) {
    if (this.config?.debug) console.debug('[AdsManager]', provider.name, status, event ?? '')
  }
}
