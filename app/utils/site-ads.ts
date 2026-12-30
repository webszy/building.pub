import { ref } from 'vue'
import { AdsManager, type AdsConfig, type Consent } from '../../ads/client/index'
import { consentOptions, parseConsent, policyVersion, type ConsentRecord } from '../../shared/consent'

export const ads = new AdsManager()
export const withdrawalFailed = ref(false)
export const preferences = ref<Consent>({ analytics: false, advertising: false })
export const preferenceKey = 'building.pub:consent:v1'
export const consentRecord = ref<ConsentRecord | null>(null)
export const consentOpen = ref(false)
export const temporaryConsent = ref(false)
let options = consentOptions({ enabled: false, production: false })

function applyConsent(value: Consent) {
  preferences.value = { analytics: value.analytics === true, advertising: options.advertising && value.advertising === true }
}

export function restoreConsent(config: AdsConfig, defaults?: Consent) {
  options = consentOptions(config)
  let raw: string | null
  try {
    raw = localStorage.getItem(preferenceKey)
  }
  catch { raw = '' }
  const record = raw ? parseConsent(raw, options.scope) : null
  // An old policy, an unreadable store or a malformed decision is never a
  // fresh visit. In particular, do not replace a previous refusal with opt-out.
  const initial = raw === null ? defaults : undefined
  temporaryConsent.value = false
  consentRecord.value = record
  applyConsent(record ?? initial ?? { analytics: false, advertising: false })
  consentOpen.value = !record
}

export function saveConsent(value: Consent) {
  applyConsent(value)
  const record = { ...preferences.value, policyVersion, scope: options.scope, savedAt: Date.now() }
  consentRecord.value = record
  consentOpen.value = false
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(record))
    temporaryConsent.value = false
    return true
  }
  catch {
    // A failed write must not leave an earlier grant in a full store.
    try { localStorage.removeItem(preferenceKey) } catch { /* Storage blocked. */ }
    temporaryConsent.value = true
    return false
  }
}

// Keep session identifiers out of event payloads and storage. A sync alone
// (e.g. an existing session opening /login) isn't evidence of a new session.
interface ClerkAttempt {
  status: string | null
  createdSessionId: string | null
}

export function completedAuth(sessionId?: string | null, client?: { signUp: ClerkAttempt, signIn: ClerkAttempt }) {
  if (!sessionId || !client) return
  if (client.signUp?.status === 'complete' && client.signUp.createdSessionId === sessionId) return 'sign_up'
  if (client.signIn?.status === 'complete' && client.signIn.createdSessionId === sessionId) return 'login'
}

// A visible product can resolve after the route, including on retry.
export const visibleProduct = ref<string>()

// Mounted public DTO only, never a route parameter, preview or server request.
export const activeDetail = ref<{ kind: 'project' | 'builder', id: string, slug: string }>()
