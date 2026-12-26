<script setup lang="ts">
import type { HomeProjectBuilder } from '~/data/discover-home'

defineProps<{ builder: HomeProjectBuilder }>()

// Show initials during SSR. An image can fail before Vue attaches its error listener.
const mounted = ref(false)
onMounted(() => { mounted.value = true })
</script>

<template>
  <UAvatar
    :src="mounted ? builder.avatar.src : undefined"
    :alt="builder.name"
    :ui="{ image: builder.avatar.imageClass, fallback: 'text-catalog-primary' }"
    class="bg-catalog-accent overflow-hidden"
    aria-hidden="true"
  />
</template>
