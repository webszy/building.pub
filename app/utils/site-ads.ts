import { ref } from 'vue'
import { AdsManager, type Consent } from '../../ads/client/index'

export const ads = new AdsManager()
export const withdrawalFailed = ref(false)
export const preferences = ref<Consent>({ analytics: false, advertising: false })
export const preferenceKey = 'building.pub:consent:v1'

export function readConsent(): Consent {
  try {
    const value = JSON.parse(localStorage.getItem(preferenceKey) || '{}')
    return { analytics: value.analytics === true, advertising: value.advertising === true }
  }
  catch { return { analytics: false, advertising: false } }
}

export function saveConsent(value: Consent) {
  preferences.value = value
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(value))
    return true
  }
  catch { return false }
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
