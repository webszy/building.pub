<script setup lang="ts">
defineProps<{ modelValue: boolean, disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [accepted: boolean] }>()
</script>

<template>
  <UCheckbox
    :model-value="modelValue" :disabled="disabled" required
    label="I am at least 18 years old, agree to the Terms of Service and have read the Privacy Policy."
    @update:model-value="emit('update:modelValue', $event === true)"
  >
    <template #description>
      <span class="flex flex-wrap gap-x-4 gap-y-1">
        <NuxtLink to="/terms" target="_blank" rel="noopener" class="underline">Terms of Service</NuxtLink>
        <NuxtLink to="/privacy" target="_blank" rel="noopener" class="underline">Privacy Policy</NuxtLink>
      </span>
    </template>
  </UCheckbox>
</template>
