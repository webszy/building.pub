import { defaultServerEvents, eventList, fresh, xEvent } from '../shared/events'
import type { AdsConfig } from '../shared/types'
import type { DeliveryStore } from './deduplication'
import { credentials } from './providers/oauth'
import { XCapi, type Conversion } from './providers/x-capi'

export function serverManager(config: AdsConfig, env: Record<string, unknown>) {
  const pixel = config.xPixel
  const auth = credentials(env)
  if (!config.enabled || !config.capiEnabled || !config.production || env.X_CAPI_ENABLED !== 'true'
    || !auth || !pixel || !/^[a-z0-9]+$/i.test(pixel.pixelId)) return
  const provider = new XCapi(pixel, auth)
  const enabled = eventList(typeof env.X_CAPI_EVENTS === 'string' ? env.X_CAPI_EVENTS : undefined, defaultServerEvents)
    .filter(name => !!xEvent(pixel.pixelId, pixel.events[name]))
  return {
    enabled,
    async track(event: Conversion, store: DeliveryStore, allowed: () => Promise<boolean>) {
      if (!enabled.includes(event.name) || !xEvent(pixel.pixelId, pixel.events[event.name])) return 'disabled'
      if (!fresh(event.conversion_time)) return 'expired'
      if (!await allowed()) return 'revoked'
      if (!await store.claim(event)) return 'duplicate'
      const result = await provider.send([event], allowed)
      if (config.debug || result.status !== 'sent') console.info('[X CAPI]', event.name, result)
      await store.finish(event.conversion_id, result)
      return result.status
    },
  }
}
