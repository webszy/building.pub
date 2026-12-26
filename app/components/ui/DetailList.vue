<script setup lang="ts">
import type { VNode } from 'vue'
import type { ContentStatus, DetailItem } from '../../types/design-system'

const props = withDefaults(defineProps<{
  items: DetailItem[]
  label: string
  status?: ContentStatus
  missingValue?: string
  emptyTitle?: string
  errorDescription?: string
}>(), { status: 'ready', missingValue: 'Not provided', emptyTitle: 'No details yet', errorDescription: undefined })
const contentStatus = computed(() => props.status === 'ready' && !props.items.length ? 'empty' : props.status)
defineSlots<{ value?: (props: { item: DetailItem }) => VNode[] }>()
</script>

<template>
  <section :aria-label="label">
    <UiAsyncState :status="contentStatus" :empty-title="emptyTitle" :error-description="errorDescription">
      <dl class="divide-y divide-default">
        <div v-for="item in items" :key="item.id" class="grid gap-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(8rem,1fr)_2fr] sm:gap-6">
          <dt class="text-sm font-medium text-muted">{{ item.label }}</dt>
          <dd class="min-w-0 text-sm wrap-anywhere text-highlighted">
            <slot name="value" :item="item">{{ item.value === null || item.value === undefined || item.value === '' ? missingValue : item.value }}</slot>
          </dd>
        </div>
      </dl>
    </UiAsyncState>
  </section>
</template>
