import { eventList, eventNames } from './events'
import type { AdsConfig } from './types'

// Explicit public allowlist. Never serialize the environment into client config.
export function adsConfig(env: Record<string, string | undefined>): AdsConfig {
  const flag = (key: string) => env[key]?.trim() === 'true'
  const id = (key: string) => env[key]?.trim() || ''
  return {
    enabled: flag('ADS_ENABLED'),
    debug: flag('ADS_DEBUG'),
    capiEnabled: flag('X_CAPI_ENABLED'),
    routes: {
      ga4: eventList(env.GA4_EVENTS, eventNames),
      'x-pixel': eventList(env.X_PIXEL_EVENTS, eventNames),
    },
    production: (env.APP_ENVIRONMENT ?? env.ADS_ENVIRONMENT) === 'production' && env.NODE_ENV !== 'test',
    ga4: { enabled: flag('GA4_ENABLED'), measurementId: id('GA4_MEASUREMENT_ID') },
    xPixel: {
      enabled: flag('X_PIXEL_ENABLED'),
      pixelId: id('X_PIXEL_ID'),
      events: {
        page_view: id('X_PIXEL_PAGE_VIEW_EVENT_ID'),
        sign_up: id('X_PIXEL_SIGN_UP_EVENT_ID'),
        login: id('X_PIXEL_LOGIN_EVENT_ID'),
        submit_product: id('X_PIXEL_SUBMIT_PRODUCT_EVENT_ID'),
        view_product: id('X_PIXEL_VIEW_PRODUCT_EVENT_ID'),
        outbound_click: id('X_PIXEL_OUTBOUND_CLICK_EVENT_ID'),
        begin_checkout: id('X_PIXEL_BEGIN_CHECKOUT_EVENT_ID'),
        purchase: id('X_PIXEL_PURCHASE_EVENT_ID'),
      },
    },
  }
}
