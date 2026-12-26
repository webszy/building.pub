<script setup lang="ts">
import type { VNode } from 'vue'
import type { ContentStatus, FeatureItem } from '../../types/design-system'

const props = withDefaults(defineProps<{
  items: FeatureItem[]
  label: string
  status?: ContentStatus
  emptyTitle?: string
  errorDescription?: string
}>(), { status: 'ready', emptyTitle: 'No features yet', errorDescription: undefined })
const contentStatus = computed(() => props.status === 'ready' && !props.items.length ? 'empty' : props.status)
defineSlots<{ footer?: (props: { item: FeatureItem }) => VNode[] }>()
</script>

<template>
  <section :aria-label="label" class="my-7">
    <UiAsyncState :status="contentStatus" :empty-title="emptyTitle" :error-description="errorDescription">
      <ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="item in items" :key="item.id" class="min-w-0">
          <UCard as="article" class="h-full" :ui="{ body: 'p-7 sm:p-7' }">
            <UIcon v-if="item.icon" :name="item.icon" class="mb-4 size-6 text-primary" aria-hidden="true" />
            <h2 class="text-xl font-semibold text-highlighted">{{ item.title }}</h2>
            <p class="mt-3 leading-relaxed text-muted">{{ item.description }}</p>
            <div v-if="$slots.footer" class="mt-5"><slot name="footer" :item="item" /></div>
          </UCard>
        </li>
      </ul>
    </UiAsyncState>
  </section>
</template>
