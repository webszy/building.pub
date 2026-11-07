<script setup lang="ts">
import type { ProjectListResponse } from '~~/shared/projects'
import { toneClass, type DiscoverTone } from '~/data/discover'

const { data } = await useFetch<ProjectListResponse>('/api/projects', {
  key: 'home-catalog-stats',
  query: { sort: 'published', page: 1, pageSize: 1 },
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})

const numberFormat = new Intl.NumberFormat('en-US')

function formatCount(value: number | undefined) {
  return typeof value === 'number' ? numberFormat.format(value) : '—'
}

const stats = computed(() => {
  const catalog = data.value?.success ? data.value.data.catalog : null
  const items: Array<{ icon: string, value: string, label: string, tone: DiscoverTone }> = [
    { icon: 'layers', value: formatCount(catalog?.projects), label: 'Total Projects', tone: 'primary' },
    { icon: 'group', value: formatCount(catalog?.builders), label: 'Active Builders', tone: 'secondary' },
    { icon: 'code_blocks', value: formatCount(catalog?.openSource), label: 'Open Source Projects', tone: 'tertiary' },
    { icon: 'rocket_launch', value: formatCount(catalog?.launchesThisWeek), label: 'Launches This Week', tone: 'warm' },
  ]
  return items
})
</script>

<template>
  <section class="w-full rounded-xl border border-stitch-border-subtle bg-stitch-surface-card p-4 shadow-sm">
    <div class="grid grid-cols-2 gap-4 divide-y divide-stitch-border-subtle md:grid-cols-4 md:divide-x md:divide-y-0">
      <div
        v-for="(stat, index) in stats"
        :key="stat.label"
        class="flex items-center gap-3.5 px-2"
        :class="index > 0 ? 'pt-3 md:pt-0' : undefined"
      >
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stitch-surface-container-low" :class="toneClass(stat.tone)">
          <span class="material-symbols-outlined text-2xl" aria-hidden="true">{{ stat.icon }}</span>
        </div>
        <div>
          <div class="font-stitch-headline text-stitch-headline-sm font-bold text-stitch-on-surface">{{ stat.value }}</div>
          <div class="text-stitch-body-sm text-stitch-text-muted">{{ stat.label }}</div>
        </div>
      </div>
    </div>
  </section>
</template>
