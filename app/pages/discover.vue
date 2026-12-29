<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'
import { discoverTabs } from '~~/shared/discover'

usePageMeta(seo.pages.discover)

const { tab, filters, resetFilters, page, projects, error, hide, hasMore, loading, loadMore } = useDiscoverFeed()
const tabs = [...discoverTabs]
</script>

<template>
  <div ref="page" class="@container/discover min-w-0">
    <h1 class="text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">Discover</h1>
    <div class="mt-2 mb-4 flex min-w-0 items-center justify-between gap-2 border-b border-catalog-border @min-[700px]/discover:mb-6">
      <div class="scrollbar-none min-w-0 overflow-x-auto">
        <UTabs
          v-model="tab"
          :items="tabs"
          variant="link"
          :content="false"
          class="w-max"
          :ui="{
            list: 'gap-1 border-0 p-0 mb-0 sm:gap-3',
            trigger: 'h-12 shrink-0 px-1.5 text-[13px] sm:px-3 sm:text-base data-[state=inactive]:text-catalog-foreground/80 data-[state=active]:font-semibold focus-visible:-outline-offset-2',
            indicator: 'bottom-0 h-[3px] bg-catalog-primary',
          }"
        />
      </div>
      <DiscoverFilters :filters="filters" @apply="filters = $event" @reset="resetFilters" />
    </div>
    <DiscoverFeed
      :key="`${tab}:${filters.category}:${filters.stage}`"
      :projects="projects"
      :error="error"
      :loading="loading"
      :has-more="hasMore"
      @hide="hide"
      @load-more="loadMore"
      @reset="resetFilters"
    />
  </div>
</template>
