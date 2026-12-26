<script setup lang="ts">
import { discoverCategories, type DiscoverFilters } from '~/data/discover-feed'
import { projectStages } from '~~/shared/projects'

const props = defineProps<{ filters: DiscoverFilters }>()
const emit = defineEmits<{ apply: [filters: DiscoverFilters], reset: [] }>()
const open = ref(false)
const draft = ref({ ...props.filters })
const active = computed(() => Boolean(props.filters.category || props.filters.stage))
const canObserve = typeof IntersectionObserver !== 'undefined'

watch(open, (visible) => {
  if (visible) draft.value = { ...props.filters }
})

function apply() {
  emit('apply', { ...draft.value })
  open.value = false
}

function reset() {
  emit('reset')
  open.value = false
}

const selectClass = 'h-10 w-full rounded-lg border border-catalog-input bg-catalog-card px-2 text-sm font-normal'
</script>

<template>
  <UPopover
    v-model:open="open"
    portal=".discovery-shell"
    :content="{ align: 'end', disableUpdateOnLayoutShift: !canObserve }"
    :ui="{ content: 'overflow-hidden rounded-[16px]' }"
  >
    <UButton
      icon="i-lucide-sliders-horizontal"
      variant="ghost"
      color="neutral"
      class="shrink-0 gap-1.5 px-1 py-2 text-[13px] sm:gap-2 sm:px-3 sm:text-base"
      :class="active ? 'text-catalog-primary' : 'text-catalog-foreground'"
      :ui="{ leadingIcon: 'size-[18px]' }"
    >
      Filters
      <span v-if="active" class="size-1.5 rounded-full bg-catalog-primary"><span class="sr-only">applied</span></span>
    </UButton>
    <template #content>
      <form class="grid w-72 max-w-[calc(100vw-2rem)] gap-4 bg-catalog-popover p-4 text-catalog-popover-foreground" @submit.prevent="apply">
        <label class="grid gap-1.5 text-sm font-medium">
          Category
          <select v-model="draft.category" :class="selectClass">
            <option value="">All categories</option>
            <option v-for="category in discoverCategories" :key="category" :value="category">{{ category }}</option>
          </select>
        </label>
        <label class="grid gap-1.5 text-sm font-medium">
          Stage
          <select v-model="draft.stage" :class="selectClass">
            <option value="">All stages</option>
            <option v-for="stage in projectStages" :key="stage" :value="stage">{{ stage }}</option>
          </select>
        </label>
        <div class="flex justify-between gap-2">
          <UButton type="button" variant="ghost" color="neutral" @click="reset">Reset</UButton>
          <UButton type="submit" class="px-5">Apply</UButton>
        </div>
      </form>
    </template>
  </UPopover>
</template>
