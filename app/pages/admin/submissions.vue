<script setup lang="ts">
definePageMeta({ middleware: 'admin' })

await navigateTo('/admin/projects', { replace: true })
</script>

<template>
  <section class="w-full pt-4 pb-4">
    <p class="text-sm text-catalog-muted-foreground">Opening project review…</p>
  </section>
</template>
