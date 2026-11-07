<script setup lang="ts">
import type { VNode } from 'vue'
import type { ContentStatus, MetricItem } from '../../types/design-system'

const props = withDefaults(defineProps<{
  items: MetricItem[]
  label: string
  status?: ContentStatus
  emptyTitle?: string
  errorDescription?: string
}>(), { status: 'ready', emptyTitle: 'No metrics yet', errorDescription: undefined })
const contentStatus = computed(() => props.status === 'ready' && !props.items.length ? 'empty' : props.status)
defineSlots<{ value?: (props: { item: MetricItem }) => VNode[] }>()
</script>

<template>
  <section :aria-label="label">
    <UiAsyncState :status="contentStatus" :empty-title="emptyTitle" :error-description="errorDescription">
      <dl class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <UCard v-for="item in items" :key="item.id">
          <dt class="text-sm font-medium text-muted">{{ item.label }}</dt>
          <dd class="mt-2 text-3xl font-semibold tracking-tight text-highlighted">
            <slot name="value" :item="item">{{ item.value }}</slot>
          </dd>
          <dd v-if="item.description" class="mt-2 text-sm text-muted">{{ item.description }}</dd>
        </UCard>
      </dl>
    </UiAsyncState>
  </section>
</template>
