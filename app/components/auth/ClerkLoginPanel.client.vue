<script setup lang="ts">
import type { ConversionReceipt } from '~~/ads/shared/events'
import { ads, completedAuth } from '~/utils/site-ads'
import { useAuth, useClerk } from '@clerk/nuxt/composables'
import { SignIn } from '@clerk/nuxt/components'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { isAllowedLoginDestination } from '~~/shared/login-redirect'
import { resolveSafeReturnTo } from '~/utils/safe-return-to'
import { clerkTheme } from '~/utils/clerk-theme'
import { useLoginModal } from '~/composables/useLoginModal'

const props = defineProps<{ destination: string }>()
const route = useRoute()
const destination = computed(() => resolveSafeReturnTo(props.destination))
const onLoginPage = computed(() => route.path === '/login')
const loginResumeUrl = computed(() => {
  const raw = onLoginPage.value ? route.query.returnTo : destination.value
  if (typeof raw !== 'string' || raw.length === 0) return '/login'
  return `/login?${new URLSearchParams({ returnTo: raw }).toString()}`
})
const { isLoaded, isSignedIn, userId, sessionId } = useAuth()
const clerk = useClerk()
const { close } = useLoginModal()
const redirectError = ref('')
const adultTermsAccepted = ref(false)
let redirectStarted = false
let redirectAttempt = 0
let redirectController: AbortController | undefined

const modalAppearance = {
  variables: clerkTheme,
  elements: {
    formButtonPrimary: 'bg-catalog-primary! text-catalog-primary-foreground! shadow-none!',
  },
}
const loginAppearance = {
  ...modalAppearance,
  elements: {
    ...modalAppearance.elements,
    rootBox: 'w-full',
    cardBox: 'w-full shadow-none',
    card: 'w-full gap-4 bg-transparent p-0 shadow-none',
    header: { display: 'none' },
    headerTitle: { display: 'none' },
    headerSubtitle: { display: 'none' },
  },
}

async function completeLoginRedirect() {
  const owner = userId.value
  if (!isLoaded.value || !isSignedIn.value || !owner || redirectStarted) return
  const session = sessionId.value
  const authEvent = completedAuth(session, clerk.value?.client)
  const attempt = ++redirectAttempt
  const controller = new AbortController()
  redirectController = controller
  redirectStarted = true
  redirectError.value = ''
  const raw = onLoginPage.value ? route.query.returnTo : destination.value
  const isCurrent = () => attempt === redirectAttempt && isLoaded.value && isSignedIn.value && userId.value === owner
  try {
    const result = await $fetch<{ to: string, signup?: ConversionReceipt }>('/api/auth/redirect-target', {
      query: typeof raw === 'string' ? { returnTo: raw } : {},
      signal: controller.signal,
    })
    if (!isCurrent()) return
    if (!isAllowedLoginDestination(result.to)) {
      throw new Error('Invalid login destination')
    }
    if (sessionId.value === session) {
      if (result.signup) ads.track('sign_up', { ...result.signup, method: 'clerk' })
      else if (authEvent === 'login') ads.track('login', { method: 'clerk' })
    }
    close()
    await navigateTo(result.to)
  }
  catch {
    if (isCurrent()) redirectError.value = 'Sign-in could not be completed. Please try again.'
  }
  finally {
    if (attempt === redirectAttempt) {
      redirectController = undefined
      redirectStarted = false
    }
  }
}

function invalidateRedirect() {
  redirectAttempt++
  redirectController?.abort()
  redirectController = undefined
  redirectStarted = false
}

watch([isLoaded, isSignedIn, userId], ([loaded, signedIn, id]) => {
  invalidateRedirect()
  redirectError.value = ''
  if (!loaded || !signedIn || !id) return
  adultTermsAccepted.value = false
  void completeLoginRedirect()
}, { immediate: true })

onBeforeUnmount(invalidateRedirect)
</script>

<template>
  <p v-if="!isLoaded" role="status" class="text-[13px] text-muted">Loading sign in…</p>
  <div v-else-if="redirectError" class="flex flex-col items-start gap-3">
    <p role="alert" class="text-[13px] text-default">{{ redirectError }}</p>
    <UButton type="button" variant="outline" @click="completeLoginRedirect">Try again</UButton>
  </div>
  <p v-else-if="isSignedIn" role="status" class="text-[13px] text-muted">Redirecting…</p>
  <div v-else class="space-y-5">
    <UiParticipationConsent v-model="adultTermsAccepted" />
    <SignIn
      v-if="adultTermsAccepted"
      routing="hash"
      :appearance="onLoginPage ? loginAppearance : modalAppearance"
      :with-sign-up="true"
      :transferable="true"
      :force-redirect-url="loginResumeUrl"
      :sign-up-force-redirect-url="loginResumeUrl"
    />
  </div>
</template>
