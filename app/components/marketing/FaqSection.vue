<script setup lang="ts">
import type { VNode } from 'vue'
import type { ContentStatus, FaqItem } from '../../types/design-system'

const props = withDefaults(defineProps<{
  title: string
  description?: string
  items: FaqItem[]
  status?: ContentStatus
  emptyTitle?: string
  errorDescription?: string
}>(), { status: 'ready', description: undefined, emptyTitle: 'No questions yet', errorDescription: undefined })
const titleId = useId()
const contentStatus = computed(() => props.status === 'ready' && !props.items.length ? 'empty' : props.status)
defineSlots<{
  answer?: (props: { item: FaqItem }) => VNode[]
  footer?: () => VNode[]
}>()
</script>

<template>
  <section :aria-labelledby="titleId" class="space-y-6">
    <header>
      <h2 :id="titleId" class="text-2xl font-semibold text-highlighted">{{ title }}</h2>
      <p v-if="description" class="mt-3 leading-relaxed text-muted">{{ description }}</p>
    </header>
    <UiAsyncState :status="contentStatus" :empty-title="emptyTitle" :error-description="errorDescription">
      <UAccordion :items="items" type="multiple">
        <template #body="{ item }"><slot name="answer" :item="item">{{ item.content }}</slot></template>
      </UAccordion>
    </UiAsyncState>
    <footer v-if="$slots.footer"><slot name="footer" /></footer>
  </section>
</template>
