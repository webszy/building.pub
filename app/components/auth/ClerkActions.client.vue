<script setup lang="ts">
import { useAuth } from '@clerk/nuxt/composables'
import { UserButton } from '@clerk/nuxt/components'
import { clerkTheme } from '~/utils/clerk-theme'
const { isLoaded, isSignedIn } = useAuth()
const { open } = useLoginModal()
</script>
<template><template v-if="isLoaded && isSignedIn"><UserButton :appearance="{ variables: clerkTheme }" /></template><UButton v-else class="bp-sign-in" :disabled="!isLoaded" @click="open()">Sign in</UButton></template>
