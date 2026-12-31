<script setup lang="ts">
const { isOpen, returnTo } = useLoginModal()
</script>
<template>
  <UModal
    v-model:open="isOpen"
    title="Welcome back"
    description="Sign in or create an account to continue."
    :ui="{ body: 'min-w-0 [scrollbar-gutter:stable_both-edges]' }"
  >
    <template #body>
      <AuthLoginPanel :destination="returnTo" />
    </template>
  </UModal>
</template>
