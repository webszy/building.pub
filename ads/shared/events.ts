import type { EventName } from './types'

export const eventNames = [
  'page_view', 'project_card_click', 'builder_view', 'view_product', 'outbound_click', 'sign_up', 'login',
  'submit_product', 'begin_checkout', 'purchase',
] as const satisfies readonly EventName[]

export type ServerEventName = 'sign_up' | 'submit_product' | 'begin_checkout' | 'purchase'
export const defaultServerEvents: ServerEventName[] = ['sign_up', 'submit_product', 'purchase']

// Pixel uses the composite tag. The v12 REST path identifies the pixel,
// so its JSON event_id is just the event segment of that same tag.
export function xEvent(pixelId: string, tag?: string) {
  const match = /^tw-([a-z0-9]+)-([a-z0-9]+)$/i.exec(tag?.trim() ?? '')
  if (!match || match[1] !== pixelId) return
  return { tag: match[0], id: match[2]! }
}

export interface ConversionReceipt {
  conversion_id: string
  conversion_time: string
}

// Local fail-closed limit, not an assertion about X's deduplication SLA.
export const maxAge = 60 * 60 * 1000

export function fresh(time: string, now = Date.now()) {
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(time)) return false
  const age = now - Date.parse(time)
  return age >= -60000 && age < maxAge
}

export function eventList(value: string | undefined, defaults: readonly EventName[]) {
  if (value === undefined) return [...defaults]
  const requested = value.split(',').map(item => item.trim())
  return eventNames.filter(name => requested.includes(name))
}
