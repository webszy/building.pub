<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'

usePageMeta()
</script>

<template>
  <UApp>
    <NuxtRouteAnnouncer />
    <AuthLoginModal />
    <NuxtLayout name="default">
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
