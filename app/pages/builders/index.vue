<script setup lang="ts">
import { builderFilters, builders, type BuilderSort } from '~/data/builders'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const search = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const filter = ref<(typeof builderFilters)[number]['value']>('all')
const sort = ref<BuilderSort>('recent')

const visibleBuilders = computed(() => {
  const query = search.value.trim().toLowerCase()
  const selected = filter.value.toLowerCase()
  const matched = builders.filter((builder) => {
    const name = builder.name.toLowerCase()
    const tags = builder.tags.join(',').toLowerCase()
    const matchesFilter = selected === 'all' || tags.includes(selected)
    const matchesSearch = query === '' || name.includes(query) || tags.includes(query)
    return matchesFilter && matchesSearch
  })

  if (sort.value === 'name-asc')
    return [...matched].sort((a, b) => a.name.localeCompare(b.name))
  if (sort.value === 'name-desc')
    return [...matched].sort((a, b) => b.name.localeCompare(a.name))
  if (sort.value === 'projects')
    return [...matched].sort((a, b) => b.projects - a.projects)
  return matched
})

const visibleCountLabel = computed(() => visibleBuilders.value.length === 0 ? '0' : `1–${visibleBuilders.value.length}`)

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
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-6 pb-10">
    <header class="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">Meet the Builders</h1>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-catalog-accent px-2.5 py-0.5 text-[11px] font-semibold text-catalog-accent-foreground">
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-catalog-primary" />
            618 active creators
          </span>
        </div>
        <p class="text-sm leading-[22px] text-catalog-muted-foreground">Discover the people behind the projects crafting in the open.</p>
      </div>
      <div class="flex items-center gap-4 self-start text-[13px] text-catalog-muted-foreground md:self-auto">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-rocket" class="size-[18px] text-catalog-primary" aria-hidden="true" />
          <span>1,842 total projects shipped</span>
        </div>
      </div>
    </header>

    <div class="flex flex-col gap-2 rounded-[20px] border border-catalog-border bg-catalog-card p-3">
      <div class="flex flex-col justify-between gap-2 lg:flex-row lg:items-center">
        <div class="relative min-w-[280px] flex-1">
          <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 size-[18px] text-catalog-muted-foreground" aria-hidden="true" />
          <input
            id="builder-search"
            ref="searchInput"
            v-model="search"
            type="text"
            class="w-full rounded-lg border border-catalog-input bg-catalog-card py-2 pr-9 pl-9 text-[13px] text-catalog-foreground transition-all placeholder:text-catalog-muted-foreground focus:bg-catalog-card focus:outline-none"
            placeholder="Search builders by name, role or tags..."
            aria-label="Search builders by name, role or tags"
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
              <option value="recent">Recently Joined</option>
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
            ? 'border-catalog-primary bg-catalog-primary font-semibold text-catalog-primary-foreground'
            : 'border-catalog-border bg-catalog-card text-catalog-muted-foreground hover:bg-catalog-muted hover:text-catalog-foreground'"
          :data-filter="item.value"
          :aria-pressed="filter === item.value"
          @click="filter = item.value"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="w-full overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card">
      <div class="relative overflow-x-auto">
        <table id="builders-table" class="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr class="bg-catalog-background/60 text-[11px] tracking-wider text-catalog-muted-foreground uppercase">
              <th class="w-[30%] py-3 pr-4 pl-6 font-semibold" scope="col">Builder</th>
              <th class="w-[25%] px-4 py-3 font-semibold" scope="col">Focus &amp; Speciality</th>
              <th class="w-[15%] px-4 py-3 font-semibold" scope="col">Portfolio</th>
              <th class="w-[15%] px-4 py-3 font-semibold" scope="col">Profiles</th>
              <th class="w-[10%] px-4 py-3 font-semibold" scope="col">Joined</th>
              <th class="w-[5%] py-3 pr-6 pl-4 text-right font-semibold" scope="col">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-catalog-border">
            <tr
              v-for="builder in visibleBuilders"
              :key="builder.profileHref"
              class="group h-[68px] transition-colors hover:bg-catalog-background/90"
            >
              <td class="py-3 pr-4 pl-6">
                <a class="flex items-center gap-3.5 transition-colors group-hover:text-catalog-primary" :href="builder.profileHref">
                  <span class="relative shrink-0">
                    <img :src="builder.avatar" :alt="builder.name" class="h-10 w-10 rounded-full object-cover shadow-sm ring-2 ring-catalog-card">
                    <span
                      v-if="builder.active"
                      class="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-catalog-card"
                      title="Active today"
                    />
                  </span>
                  <span class="truncate text-base font-bold text-catalog-foreground transition-colors group-hover:text-catalog-primary">{{ builder.name }}</span>
                </a>
              </td>
              <td class="px-4 py-3">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-for="tag in builder.tags"
                    :key="tag"
                    class="rounded bg-catalog-muted px-2 py-0.5 text-[11px] font-medium text-catalog-muted-foreground"
                  >{{ tag }}</span>
                </div>
              </td>
              <td class="px-4 py-3">
                <a class="inline-flex items-center gap-1.5 text-[13px] font-medium text-catalog-muted-foreground transition-colors hover:text-catalog-foreground" :href="builder.projectsHref">
                  <UIcon name="i-lucide-folder-open" class="size-4 text-catalog-muted-foreground" aria-hidden="true" />
                  <span class="underline decoration-catalog-border underline-offset-4">{{ projectLabel(builder.projects) }}</span>
                </a>
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2 text-catalog-muted-foreground">
                  <a
                    v-for="link in builder.profiles"
                    :key="link.href"
                    class="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-catalog-muted hover:text-catalog-foreground"
                    :href="link.href"
                    :title="link.title"
                    :aria-label="link.title"
                  >
                    <UIcon :name="link.icon" class="size-[18px]" aria-hidden="true" />
                  </a>
                </div>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">
                <span class="text-[13px] text-catalog-muted-foreground">{{ builder.joined }}</span>
              </td>
              <td class="py-3 pr-6 pl-4 text-right">
                <a
                  class="inline-flex h-8 w-8 items-center justify-center rounded-full text-catalog-muted-foreground transition-all group-hover:translate-x-1 group-hover:bg-catalog-accent group-hover:text-catalog-primary"
                  :href="builder.profileHref"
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
        <p class="mx-auto mb-4 max-w-sm text-[13px] text-catalog-muted-foreground">Try adjusting your search criteria or removing filter tags to see more creators.</p>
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
        Showing <span id="visible-count" class="font-semibold text-catalog-foreground">{{ visibleCountLabel }}</span> of <span class="font-semibold text-catalog-foreground">618</span> builders
      </div>
      <nav aria-label="Pagination" class="flex max-w-full items-center gap-0.5 sm:gap-1.5">
        <button type="button" class="rounded-lg px-3 py-1.5 text-[13px] font-medium text-catalog-muted-foreground opacity-40" disabled>
          Previous
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg bg-catalog-primary text-[13px] font-semibold text-catalog-primary-foreground shadow-sm" aria-current="page">
          1
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-[13px] font-medium text-catalog-muted-foreground hover:bg-catalog-card hover:text-catalog-foreground">
          2
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-[13px] font-medium text-catalog-muted-foreground hover:bg-catalog-card hover:text-catalog-foreground">
          3
        </button>
        <span class="w-7 text-center text-[13px] text-catalog-muted-foreground">...</span>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-[13px] font-medium text-catalog-muted-foreground hover:bg-catalog-card hover:text-catalog-foreground">
          52
        </button>
        <button type="button" class="rounded-lg px-3 py-1.5 text-[13px] font-medium text-catalog-muted-foreground hover:bg-catalog-card hover:text-catalog-foreground">
          Next
        </button>
      </nav>
    </div>
  </div>
</template>
