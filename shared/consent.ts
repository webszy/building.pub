import type { AdsConfig, Consent } from '../ads/shared/types'

// Bump for material changes to purposes or policy wording. A new provider
// also invalidates the old choice, even when the category name is unchanged.
export const policyVersion = 2

export function consentOptions(config: AdsConfig) {
  const google = !!(config.enabled && config.ga4?.enabled && config.ga4.measurementId)
  const pixel = !!(config.enabled && config.xPixel?.enabled && config.xPixel.pixelId)
  const capi = !!(config.enabled && config.capiEnabled && config.xPixel?.pixelId)
  return {
    google, advertising: pixel || capi,
    scope: ['site', google && 'ga4', pixel && 'x-pixel', capi && 'x-capi'].filter(Boolean).join(','),
  }
}

export interface ConsentRecord extends Consent {
  policyVersion: number
  scope: string
  savedAt: number
}

export function parseConsent(raw: string, scope: string): ConsentRecord | null {
  try {
    const record = JSON.parse(raw)
    if (record?.policyVersion !== policyVersion || record.scope !== scope
      || typeof record.analytics !== 'boolean' || typeof record.advertising !== 'boolean'
      || !Number.isSafeInteger(record.savedAt) || record.savedAt <= 0 || record.savedAt > Date.now()) return null
    const { analytics, advertising, savedAt } = record
    return { policyVersion, scope, analytics, advertising, savedAt }
  } catch { return null }
}

// Only add a country after review for each purpose. Never infer permission
// from absence in a blocklist. No countries have been approved yet.
const reviewedDefaults: ReadonlyMap<string, Consent> = new Map()

export function regionalDefaults(cf: unknown, reviewed = reviewedDefaults): Consent {
  const country = cf && typeof cf === 'object' && 'country' in cf ? cf.country : undefined
  if (typeof country === 'string' && /^[A-Z]{2}$/.test(country) && country !== 'XX') {
    const rule = reviewed.get(country)
    if (rule) return { analytics: rule.analytics === true, advertising: rule.advertising === true }
  }
  return { analytics: false, advertising: false }
}
