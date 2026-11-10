<script setup lang="ts">
import { isIndexablePath } from '~~/shared/indexing'

const config = useRuntimeConfig()
const route = useRoute()
useHead({ titleTemplate: title => title ? `${title} · ${config.public.siteName}` : config.public.siteName })
useSeoMeta({
  description: () => config.public.siteDescription,
  robots: () => isIndexablePath(route.path, Object.keys(route.query).length > 0) ? undefined : 'noindex',
})
</script>
<template>
  <UApp><NuxtRouteAnnouncer /><AuthLoginModal /><NuxtLayout><NuxtPage /></NuxtLayout></UApp>
</template>
