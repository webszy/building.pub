<script setup lang="ts">
import { useAuth } from '@clerk/nuxt/composables'
import { SignIn } from '@clerk/nuxt/components'
import { isAllowedLoginDestination } from '~~/shared/login-redirect'
import { resolveSafeReturnTo } from '~/utils/safe-return-to'

const props = defineProps<{ destination: string }>()
const route = useRoute()
const destination = computed(() => resolveSafeReturnTo(props.destination))
const onLoginPage = computed(() => route.path === '/login')
const loginResumeUrl = computed(() => {
  const raw = route.query.returnTo
  if (typeof raw !== 'string' || raw.length === 0) return '/login'
  return `/login?${new URLSearchParams({ returnTo: raw }).toString()}`
})
const redirectUrl = computed(() => onLoginPage.value ? loginResumeUrl.value : destination.value)
const { isLoaded, isSignedIn } = useAuth()
const { close } = useLoginModal()
const redirectError = ref('')
let redirectStarted = false

const loginAppearance = {
  variables: {
    colorPrimary: '#1b1b1e',
    colorText: '#1b1b1e',
    colorTextSecondary: '#71717a',
    colorBackground: '#fafafa',
    colorInputBackground: '#ffffff',
    colorInputText: '#1b1b1e',
    borderRadius: '0.5rem',
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
    fontFamilyButtons: 'Inter, ui-sans-serif, system-ui, sans-serif',
  },
  elements: {
    rootBox: 'w-full',
    cardBox: 'w-full shadow-none',
    card: 'w-full gap-4 bg-transparent p-0 shadow-none',
    header: { display: 'none' },
    headerTitle: { display: 'none' },
    headerSubtitle: { display: 'none' },
  },
}

async function completeLoginRedirect() {
  redirectError.value = ''
  const raw = route.query.returnTo
  try {
    const result = await $fetch<{ to: string }>('/api/auth/redirect-target', {
      query: typeof raw === 'string' ? { returnTo: raw } : {},
    })
    if (!isAllowedLoginDestination(result.to)) {
      redirectError.value = 'Sign-in could not be completed. Refresh and try again.'
      redirectStarted = false
      return
    }
    await navigateTo(result.to)
  }
  catch {
    redirectError.value = 'Sign-in could not be completed. Refresh and try again.'
    redirectStarted = false
  }
}

watch([isLoaded, isSignedIn], ([loaded, signedIn]) => {
  if (!loaded || !signedIn) return
  close()
  if (!onLoginPage.value) {
    void navigateTo(destination.value)
    return
  }
  if (redirectStarted) return
  redirectStarted = true
  void completeLoginRedirect()
}, { immediate: true })
</script>

<template>
  <p v-if="!isLoaded" role="status" class="text-stitch-body-sm text-stitch-text-muted">Loading sign in…</p>
  <p v-else-if="redirectError" role="alert" class="text-stitch-body-sm text-stitch-on-surface">{{ redirectError }}</p>
  <p v-else-if="isSignedIn" role="status" class="text-stitch-body-sm text-stitch-text-muted">Redirecting…</p>
  <SignIn
    v-else
    routing="hash"
    :appearance="onLoginPage ? loginAppearance : undefined"
    :with-sign-up="true"
    :transferable="true"
    :force-redirect-url="redirectUrl"
    :sign-up-force-redirect-url="redirectUrl"
  />
</template>
