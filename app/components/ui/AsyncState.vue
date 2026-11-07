<script setup lang="ts">
import type { VNode } from 'vue'
import type { ContentStatus } from '../../types/design-system'

withDefaults(defineProps<{
  status?: ContentStatus
  loadingLabel?: string
  emptyTitle?: string
  emptyDescription?: string
  errorTitle?: string
  errorDescription?: string
  retryLabel?: string
}>(), {
  status: 'ready',
  loadingLabel: 'Loading…',
  emptyTitle: 'Nothing here yet',
  emptyDescription: undefined,
  errorTitle: 'Something went wrong',
  errorDescription: undefined,
  retryLabel: undefined,
})
defineEmits<{ retry: [] }>()
defineSlots<{
  default?: () => VNode[]
  loading?: () => VNode[]
  empty?: () => VNode[]
  error?: () => VNode[]
}>()
</script>

<template>
  <div :data-state="status" :aria-busy="status === 'loading' ? true : undefined">
    <div v-if="status === 'loading'" role="status" aria-live="polite">
      <span class="sr-only">{{ loadingLabel }}</span>
      <slot name="loading">
        <div class="space-y-3" aria-hidden="true">
          <USkeleton class="h-6 w-1/3" />
          <USkeleton class="h-20 w-full" />
        </div>
      </slot>
    </div>
    <slot v-else-if="status === 'empty'" name="empty">
      <UEmpty :title="emptyTitle" :description="emptyDescription" />
    </slot>
    <div v-else-if="status === 'error'" role="alert">
      <slot name="error">
        <UAlert color="error" variant="soft" :title="errorTitle" :description="errorDescription">
          <template v-if="retryLabel" #actions>
            <UButton color="error" variant="outline" @click="$emit('retry')">{{ retryLabel }}</UButton>
          </template>
        </UAlert>
      </slot>
    </div>
    <slot v-else />
  </div>
</template>
