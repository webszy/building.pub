<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useFetch } from '#imports'
import type { BuilderListResponse } from '~~/shared/builders'
import { listGraph } from '~~/shared/geo'
import { formatProjectPublishedAt } from '~~/shared/projects'
import { builderFilters, profileLinks, type BuilderSort } from '~/data/builders'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const { data, status, refresh } = await useFetch<BuilderListResponse>('/api/builders', {
  retry: 0,
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})
const list = computed(() => status.value === 'success' && data.value?.success ? data.value.data : null)
const contentStatus = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'loading'
  if (!list.value) return 'error'
  return list.value.total ? 'ready' : 'empty'
})

const search = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const filter = ref<(typeof builderFilters)[number]['value']>('all')
const sort = ref<BuilderSort>('recent')

const page = ref(1)
const pageSize = 12
watch([search, filter, sort, list], () => { page.value = 1 })

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  const matched = (list.value?.builders ?? []).filter(builder =>
    (filter.value === 'all' || builder.type === filter.value)
    && [builder.name, builder.slug, builder.type, builder.headline].some(text => text?.toLowerCase().includes(query)),
  )
  if (sort.value === 'name-asc') return matched.sort((a, b) => a.name.localeCompare(b.name))
  if (sort.value === 'name-desc') return matched.sort((a, b) => b.name.localeCompare(a.name))
  if (sort.value === 'projects') return matched.sort((a, b) => b.projectCount - a.projectCount)
  return matched
})
const offset = computed(() => (page.value - 1) * pageSize)
const visibleBuilders = computed(() => filtered.value.slice(offset.value, offset.value + pageSize))
const visibleCountLabel = computed(() => {
  const length = visibleBuilders.value.length
  if (!length) return '0'
  if (length === 1) return String(offset.value + 1)
  return `${offset.value + 1}–${offset.value + length}`
})

function projectLabel(count: number) {
  return `${count} ${count === 1 ? 'project' : 'projects'}`
}

function clearSearch() {
  search.value = ''
  searchInput.value?.focus()
}

function resetFilters() {
  search.value = ''
  filter.value = 'all'
}

usePageMeta(seo.pages.builders)
usePublicGraph(() => listGraph('builder', visibleBuilders.value))
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-6 pb-10">
    <header class="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-3">
          <h1 id="builders-title" class="text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">Meet the Builders</h1>
          <span v-if="list" class="inline-flex items-center gap-1.5 rounded-full bg-catalog-accent px-2.5 py-0.5 text-[11px] font-semibold text-catalog-accent-foreground">
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-catalog-brand" />
            {{ list.total }} {{ list.total === 1 ? 'builder' : 'builders' }}
          </span>
        </div>
        <p class="text-sm leading-[22px] text-catalog-muted-foreground">Discover the people behind the projects crafting in the open.</p>
      </div>
      <div v-if="list" class="flex items-center gap-4 self-start text-[13px] text-catalog-muted-foreground md:self-auto">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-rocket" class="size-[18px] text-catalog-primary" aria-hidden="true" />
          <span>{{ projectLabel(list.projectCount) }} published</span>
        </div>
      </div>
    </header>

    <UiAsyncState
      :status="contentStatus"
      loading-label="Loading builders…"
      empty-title="No public builders yet"
      error-title="Couldn’t load builders"
      retry-label="Try Again"
      @retry="refresh()"
    >
      <div class="flex flex-col gap-6">
        <div class="flex flex-col gap-2 rounded-[20px] border border-catalog-border bg-catalog-card p-3">
          <div class="flex flex-col justify-between gap-2 lg:flex-row lg:items-center">
            <div class="relative min-w-[min(100%,280px)] flex-1">
              <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 size-[18px] text-catalog-muted-foreground" aria-hidden="true" />
              <input
                id="builder-search"
                ref="searchInput"
                v-model="search"
                type="text"
                class="bp-list-search w-full rounded-lg border border-catalog-input bg-catalog-card py-2 pr-9 pl-9 text-[13px] text-catalog-foreground transition-colors placeholder:text-catalog-muted-foreground focus:bg-catalog-card focus:outline-none"
                placeholder="Search builders by name, type or headline..."
                aria-label="Search builders by name, type or headline"
              >
              <button
                v-show="search.trim().length > 0"
                id="clear-search"
                type="button"
                class="absolute top-1/2 right-3 -translate-y-1/2 text-catalog-muted-foreground hover:text-catalog-foreground"
                aria-label="Clear search"
                @click="clearSearch"
              >
                <UIcon name="i-lucide-x" class="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <label class="text-[11px] font-semibold tracking-wider text-catalog-muted-foreground uppercase" for="builder-sort">Sort by</label>
              <div class="relative">
                <select
                  id="builder-sort"
                  v-model="sort"
                  class="cursor-pointer appearance-none rounded-lg border border-catalog-input bg-catalog-card py-2 pr-8 pl-3 text-[13px] text-catalog-foreground transition-colors hover:bg-catalog-muted focus:outline-none"
                >
                  <option value="recent">Recently Listed</option>
                  <option value="name-asc">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                  <option value="projects">Most Projects</option>
                </select>
                <UIcon name="i-lucide-chevron-down" class="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 size-4 text-catalog-muted-foreground" aria-hidden="true" />
              </div>
            </div>
          </div>
          <div class="scrollbar-none flex items-center gap-1.5 overflow-x-auto pt-0.5 pb-1 text-xs font-semibold">
            <button
              v-for="item in builderFilters"
              :key="item.value"
              type="button"
              class="shrink-0 rounded-full border px-3 py-1.5 transition-colors"
              :class="filter === item.value
                ? 'bp-filter-active border-transparent bg-catalog-primary font-semibold text-catalog-primary-foreground'
                : 'border-catalog-border bg-catalog-card text-catalog-muted-foreground hover:bg-catalog-muted hover:text-catalog-foreground'"
              :data-filter="item.value"
              :aria-pressed="filter === item.value"
              @click="filter = item.value"
            >
              {{ item.label }}
            </button>
          </div>
        </div>

        <div class="bp-panel w-full overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card">
          <div class="relative overflow-x-auto">
            <table id="builders-table" aria-labelledby="builders-title" class="w-full min-w-[920px] border-collapse text-left">
              <thead>
                <tr class="bg-catalog-background/60 text-[11px] tracking-wider text-catalog-muted-foreground uppercase">
                  <th class="w-[30%] py-3 pr-4 pl-6 font-semibold" scope="col">Builder</th>
                  <th class="w-[25%] px-4 py-3 font-semibold" scope="col">Builder Type</th>
                  <th class="w-[15%] px-4 py-3 font-semibold" scope="col">Portfolio</th>
                  <th class="w-[15%] px-4 py-3 font-semibold" scope="col">Profiles</th>
                  <th class="w-[10%] px-4 py-3 font-semibold" scope="col">Listed</th>
                  <th class="w-[5%] py-3 pr-6 pl-4 text-right font-semibold" scope="col">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-catalog-border">
                <tr
                  v-for="builder in visibleBuilders"
                  :key="builder.id"
                  class="group h-[68px] transition-colors hover:bg-catalog-background/90"
                >
                  <td class="py-3 pr-4 pl-6">
                    <a class="flex items-center gap-3.5 transition-colors group-hover:text-catalog-primary" :href="`/builder/${builder.slug}`">
                      <UAvatar :src="builder.avatarUrl || undefined" :alt="builder.name" class="size-10 shrink-0 shadow-sm ring-2 ring-catalog-card" />
                      <span class="truncate text-base font-bold text-catalog-foreground transition-colors group-hover:text-catalog-primary">{{ builder.name }}</span>
                    </a>
                  </td>
                  <td class="px-4 py-3">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        v-if="builder.type"
                        class="bp-tag rounded bg-catalog-muted px-2 py-0.5 text-[11px] font-medium text-catalog-muted-foreground"
                      >{{ builder.type }}</span>
                    </div>
                  </td>
                  <td class="px-4 py-3">
                    <a class="inline-flex items-center gap-1.5 text-[13px] font-medium text-catalog-muted-foreground transition-colors hover:text-catalog-foreground" :href="`/builder/${builder.slug}#projects`">
                      <UIcon name="i-lucide-folder-open" class="size-4 text-catalog-muted-foreground" aria-hidden="true" />
                      <span class="underline decoration-catalog-border underline-offset-4">{{ projectLabel(builder.projectCount) }}</span>
                    </a>
                  </td>
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-2 text-catalog-muted-foreground">
                      <a
                        v-for="link in profileLinks(builder)"
                        :key="link.title"
                        class="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-catalog-muted hover:text-catalog-foreground"
                        :href="link.href"
                        target="_blank"
                        rel="noopener noreferrer"
                        :title="link.title"
                        :aria-label="link.title"
                      >
                        <UIcon :name="link.icon" class="size-[18px]" aria-hidden="true" />
                      </a>
                    </div>
                  </td>
                  <td class="px-4 py-3 whitespace-nowrap">
                    <time v-if="builder.publishedAt" :datetime="builder.publishedAt" class="text-[13px] text-catalog-muted-foreground">{{ formatProjectPublishedAt(builder.publishedAt) }}</time>
                  </td>
                  <td class="py-3 pr-6 pl-4 text-right">
                    <a
                      class="inline-flex h-8 w-8 items-center justify-center rounded-full text-catalog-muted-foreground transition-colors group-hover:translate-x-1 group-hover:bg-catalog-accent group-hover:text-catalog-primary"
                      :href="`/builder/${builder.slug}`"
                      :aria-label="`Open ${builder.name}`"
                    >
                      <UIcon name="i-lucide-arrow-right" class="size-[18px]" aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="visibleBuilders.length === 0" class="px-6 py-16 text-center">
            <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-catalog-background text-catalog-muted-foreground">
              <UIcon name="i-lucide-user-search" class="size-6" aria-hidden="true" />
            </div>
            <h2 class="mb-1 text-[18px] leading-[26px] font-semibold tracking-[-0.005em] text-catalog-foreground">No builders found</h2>
            <p class="mx-auto mb-4 max-w-sm text-[13px] text-catalog-muted-foreground">Try adjusting your search criteria or removing filters to see more creators.</p>
            <button
              id="reset-filters"
              type="button"
              class="rounded-lg bg-catalog-background px-4 py-2 text-xs font-semibold text-catalog-foreground transition-colors hover:bg-catalog-muted"
              @click="resetFilters"
            >
              Reset all filters
            </button>
          </div>
        </div>

        <div class="flex flex-col items-center justify-between gap-4 px-1 pt-2 sm:flex-row">
          <div class="text-[13px] text-catalog-muted-foreground">
            Showing <span id="visible-count" class="font-semibold text-catalog-foreground">{{ visibleCountLabel }}</span> of <span class="font-semibold text-catalog-foreground">{{ filtered.length }}</span> {{ filtered.length === 1 ? 'builder' : 'builders' }}
          </div>
          <nav v-if="filtered.length > pageSize" aria-label="Pagination" class="flex items-center gap-2">
            <UButton color="neutral" variant="ghost" :disabled="page === 1" @click="page--">Previous</UButton>
            <span aria-current="page" class="bp-filter-active rounded-lg bg-catalog-primary px-3 py-2 text-sm text-catalog-primary-foreground">{{ page }}</span>
            <UButton color="neutral" variant="ghost" :disabled="offset + pageSize >= filtered.length" @click="page++">Next</UButton>
          </nav>
        </div>
      </div>
    </UiAsyncState>
  </div>
</template>
