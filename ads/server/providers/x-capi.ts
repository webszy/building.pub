import { validField } from '../../shared/attribution'
import { fresh, xEvent, type ConversionReceipt, type ServerEventName } from '../../shared/events'
import type { AdsConfig } from '../../shared/types'
import { authorization, type Credentials } from './oauth'

export interface Conversion extends ConversionReceipt {
  name: ServerEventName
  twclid: string
  value?: number
}

export interface Delivery {
  status: 'sent' | 'rejected' | 'expired' | 'revoked' | 'failed' | 'uncertain'
  attempts: number
  http?: number
}

export class XCapi {
  private pixel: NonNullable<AdsConfig['xPixel']>
  private auth: Credentials

  constructor(pixel: NonNullable<AdsConfig['xPixel']>, auth: Credentials) {
    this.pixel = pixel
    this.auth = auth
  }

  // Caller supplies a consent check for the entire batch. Never retry a partial success.
  async send(batch: Conversion[], allowed: () => Promise<boolean>): Promise<Delivery> {
    if (!batch.length || batch.length > 100) return { status: 'rejected', attempts: 0 }
    const conversions = []
    const ids = new Set<string>()
    for (const item of batch) {
      const event = xEvent(this.pixel.pixelId, this.pixel.events[item.name])
      if (!event || typeof item.twclid !== 'string' || typeof item.conversion_id !== 'string'
        || !validField('twclid', item.twclid) || !/^[\w-]{1,128}$/.test(item.conversion_id)
        || ids.has(item.conversion_id)
        || (item.value !== undefined && (!Number.isFinite(item.value) || item.value < 0))) {
        return { status: 'rejected', attempts: 0 }
      }
      ids.add(item.conversion_id)
      conversions.push({
        event_id: event.id,
        conversion_id: item.conversion_id,
        conversion_time: item.conversion_time,
        identifiers: [{ twclid: item.twclid }],
        ...(item.value !== undefined && { value: item.value.toFixed(2) }),
      })
    }
    const body = JSON.stringify({ conversions })
    const url = 'https://ads-api.x.com/12/measurement/conversions/' + this.pixel.pixelId
    for (let attempts = 1; attempts <= 3; attempts++) {
      if (!conversions.every(item => fresh(item.conversion_time))) return { status: 'expired', attempts: attempts - 1 }
      if (!await allowed()) return { status: 'revoked', attempts: attempts - 1 }
      const header = await authorization(this.auth, url)
      let http: number | undefined
      let delay = 250 * 2 ** (attempts - 1)
      try {
        const response = await fetch(url, {
          method: 'POST', headers: { Authorization: header, 'Content-Type': 'application/json' },
          body, signal: AbortSignal.timeout(4000), redirect: 'manual',
        })
        http = response.status
        if (http === 200) {
          const result = await response.json().catch(() => null) as { data?: { conversions_processed?: number } } | null
          return { status: result?.data?.conversions_processed === batch.length ? 'sent' : 'uncertain', http, attempts }
        }
        if (http !== 429 && http !== 408 && http < 500) return { status: 'rejected', http, attempts }
        const retry = response.headers.get('retry-after')
        const reset = response.headers.get('x-rate-limit-reset')
        if (retry) delay = Math.max(delay, /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now())
        else if (http === 429 && reset) delay = Math.max(delay, Number(reset) * 1000 - Date.now())
      }
      catch { /* Do not log request headers, bodies, or arbitrary error messages. */ }
      if (attempts === 3 || !Number.isFinite(delay) || delay > 3000) return { status: 'failed', attempts, http }
      await new Promise(resolve => setTimeout(resolve, delay))
    }
    return { status: 'failed', attempts: 3 }
  }
}
