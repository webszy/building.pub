import type { ConversionReceipt } from './events'

export interface Consent {
  analytics: boolean
  advertising: boolean
}

export interface PageView {
  path: string
  title?: string
}

type Auth = { method?: string }
type Product = { item_id: string }
export interface Events {
  page_view: PageView
  sign_up: Auth & Partial<ConversionReceipt>
  login: Auth
  submit_product: ConversionReceipt | undefined
  project_card_click: Product
  builder_view: Product
  view_product: Product
  outbound_click: Product
  begin_checkout: Product & Partial<ConversionReceipt>
  purchase: { transaction_id: string, conversion_time?: string } & ({ value: number, currency: string } | { value?: never, currency?: never })
}
export type EventName = keyof Events
export type Conversion = Exclude<EventName, 'page_view'>
export type AdsEvent = { [K in EventName]: { name: K, params: Events[K] } }[EventName]

export interface Provider {
  name: string
  purpose: keyof Consent
  enabled: boolean
  accepts?(event: AdsEvent): boolean
  init(): Promise<void>
  setConsent(granted: boolean): void
  pageView(page: PageView): boolean
  track(event: Exclude<AdsEvent, { name: 'page_view' }>): boolean
}

export interface AdsConfig {
  enabled: boolean
  production: boolean
  debug?: boolean
  capiEnabled?: boolean
  routes?: { ga4: string[], 'x-pixel': string[] }
  consent?: Partial<Consent>
  ga4?: { enabled: boolean, measurementId: string }
  xPixel?: { enabled: boolean, pixelId: string, events: Partial<Record<EventName, string>> }
}
