<script setup lang="ts">
withDefaults(defineProps<{ destination?: string }>(), { destination: '/' })
const configured = useRuntimeConfig().public.clerkConfigured
</script>
<template><ClientOnly v-if="configured"><AuthClerkLoginPanel :destination="destination" /><template #fallback><p role="status" class="bp-copy">Loading sign in…</p></template></ClientOnly><p v-else class="bp-copy bp-notice" role="status">Sign in is not available yet. Please try again later.</p></template>
