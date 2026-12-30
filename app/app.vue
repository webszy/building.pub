<script setup lang="ts">
useState('preview-origin', () => useRequestEvent()?.context.previewOrigin ?? null)
useState('agent-origin', () => useRequestEvent()?.context.agentOrigin ?? '')
useState('allow-index', () => useRequestEvent()?.context.allowIndex === true)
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
