<script setup lang="ts">
import { builderFilters, builders, type BuilderSort } from '~/data/builders'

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

useSeoMeta({
  title: 'Meet the Builders',
  description: 'Discover the people behind the projects crafting in the open.',
})
</script>

<template>
  <div class="mx-auto flex w-full max-w-[1240px] flex-col gap-6 pb-10">
    <header class="flex flex-col gap-4 pt-2 md:flex-row md:items-end md:justify-between">
      <div class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="font-stitch-headline text-[32px] leading-10 font-semibold tracking-tight text-stitch-on-surface">Meet the Builders</h1>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-[#ffdbca]/30 px-2.5 py-0.5 text-stitch-label-sm font-semibold text-[#783200]">
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary-container" />
            618 active creators
          </span>
        </div>
        <p class="text-sm leading-[22px] text-stitch-text-muted">Discover the people behind the projects crafting in the open.</p>
      </div>
      <div class="flex items-center gap-4 self-start text-stitch-body-sm text-stitch-text-muted md:self-auto">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-lg text-stitch-primary-container" aria-hidden="true">rocket_launch</span>
          <span>1,842 total projects shipped</span>
        </div>
      </div>
    </header>

    <div class="flex flex-col gap-2 rounded-xl bg-stitch-surface-card p-2 shadow-sm">
      <div class="flex flex-col justify-between gap-2 lg:flex-row lg:items-center">
        <div class="relative min-w-[280px] flex-1">
          <span class="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg text-stitch-text-muted" aria-hidden="true">search</span>
          <input
            id="builder-search"
            ref="searchInput"
            v-model="search"
            type="text"
            class="w-full rounded-lg bg-stitch-surface-canvas py-2 pr-9 pl-9 text-stitch-body-sm text-stitch-on-surface transition-all placeholder:text-stitch-text-muted focus:bg-stitch-surface-card focus:outline-none"
            placeholder="Search builders by name, role or tags..."
            aria-label="Search builders by name, role or tags"
          >
          <button
            v-show="search.trim().length > 0"
            id="clear-search"
            type="button"
            class="absolute top-1/2 right-3 -translate-y-1/2 text-stitch-text-muted hover:text-stitch-on-surface"
            aria-label="Clear search"
            @click="clearSearch"
          >
            <span class="material-symbols-outlined text-sm" aria-hidden="true">close</span>
          </button>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <label class="text-stitch-label-sm font-semibold tracking-wider text-stitch-text-muted uppercase" for="builder-sort">Sort by</label>
          <div class="relative">
            <select
              id="builder-sort"
              v-model="sort"
              class="cursor-pointer appearance-none rounded-lg bg-stitch-surface-canvas py-2 pr-8 pl-3 text-stitch-body-sm text-stitch-on-surface transition-colors hover:bg-stitch-surface-container-low focus:outline-none"
            >
              <option value="recent">Recently Joined</option>
              <option value="name-asc">Name A–Z</option>
              <option value="name-desc">Name Z–A</option>
              <option value="projects">Most Projects</option>
            </select>
            <span class="material-symbols-outlined pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-base text-stitch-text-muted" aria-hidden="true">expand_more</span>
          </div>
        </div>
      </div>
      <div class="stitch-scroll flex items-center gap-1.5 overflow-x-auto pt-0.5 pb-1 text-stitch-label-md font-semibold">
        <button
          v-for="item in builderFilters"
          :key="item.value"
          type="button"
          class="shrink-0 rounded-lg px-3 py-1.5 transition-colors"
          :class="filter === item.value
            ? 'bg-stitch-inverse-surface font-semibold text-stitch-inverse-on-surface shadow-sm'
            : 'bg-stitch-surface-canvas text-stitch-text-muted hover:bg-stitch-surface-container-low hover:text-stitch-on-surface'"
          :data-filter="item.value"
          @click="filter = item.value"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="w-full overflow-hidden rounded-xl bg-stitch-surface-card shadow-sm">
      <div class="overflow-x-auto">
        <table id="builders-table" class="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr class="bg-stitch-surface-canvas/60 text-stitch-label-sm tracking-wider text-stitch-text-muted uppercase">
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
          <tbody class="divide-y divide-[#F4F4F5]">
            <tr
              v-for="builder in visibleBuilders"
              :key="builder.profileHref"
              class="group h-[68px] transition-colors hover:bg-stitch-surface-canvas/90"
            >
              <td class="py-3 pr-4 pl-6">
                <a class="flex items-center gap-3.5 transition-colors group-hover:text-stitch-primary-container" :href="builder.profileHref">
                  <span class="relative shrink-0">
                    <img :src="builder.avatar" :alt="builder.name" class="h-10 w-10 rounded-full object-cover shadow-sm ring-2 ring-stitch-surface-card">
                    <span
                      v-if="builder.active"
                      class="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-stitch-surface-card"
                      title="Active today"
                    />
                  </span>
                  <span class="truncate font-stitch-headline text-stitch-body-lg font-bold text-stitch-on-surface transition-colors group-hover:text-stitch-primary-container">{{ builder.name }}</span>
                </a>
              </td>
              <td class="px-4 py-3">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-for="tag in builder.tags"
                    :key="tag"
                    class="rounded bg-[#F1F5F9] px-2 py-0.5 text-stitch-label-sm font-medium text-stitch-text-muted"
                  >{{ tag }}</span>
                </div>
              </td>
              <td class="px-4 py-3">
                <a class="inline-flex items-center gap-1.5 text-stitch-body-sm font-medium text-stitch-text-muted transition-colors hover:text-stitch-on-surface" :href="builder.projectsHref">
                  <span class="material-symbols-outlined text-base text-stitch-text-muted" aria-hidden="true">folder_open</span>
                  <span class="underline decoration-stitch-border-subtle underline-offset-4">{{ projectLabel(builder.projects) }}</span>
                </a>
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2 text-stitch-text-muted">
                  <a
                    v-for="link in builder.profiles"
                    :key="link.href"
                    class="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#eae7eb] hover:text-stitch-on-surface"
                    :href="link.href"
                    :title="link.title"
                    :aria-label="link.title"
                  >
                    <span class="material-symbols-outlined text-lg" aria-hidden="true">{{ link.icon }}</span>
                  </a>
                </div>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">
                <span class="text-stitch-body-sm text-stitch-text-muted">{{ builder.joined }}</span>
              </td>
              <td class="py-3 pr-6 pl-4 text-right">
                <a
                  class="inline-flex h-8 w-8 items-center justify-center rounded-full text-stitch-text-muted transition-all group-hover:translate-x-1 group-hover:bg-[#ffdbca]/20 group-hover:text-stitch-primary-container"
                  :href="builder.profileHref"
                  :aria-label="`Open ${builder.name}`"
                >
                  <span class="material-symbols-outlined text-lg" aria-hidden="true">arrow_forward</span>
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="visibleBuilders.length === 0" class="px-6 py-16 text-center">
        <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-stitch-surface-canvas text-stitch-text-muted">
          <span class="material-symbols-outlined text-2xl" aria-hidden="true">person_search</span>
        </div>
        <h2 class="mb-1 font-stitch-headline text-[18px] leading-[26px] font-semibold tracking-[-0.005em] text-stitch-on-surface">No builders found</h2>
        <p class="mx-auto mb-4 max-w-sm text-stitch-body-sm text-stitch-text-muted">Try adjusting your search criteria or removing filter tags to see more creators.</p>
        <button
          id="reset-filters"
          type="button"
          class="rounded-lg bg-stitch-surface-canvas px-4 py-2 text-stitch-label-md font-semibold text-stitch-on-surface transition-colors hover:bg-[#eae7eb]"
          @click="resetFilters"
        >
          Reset all filters
        </button>
      </div>
    </div>

    <div class="flex flex-col items-center justify-between gap-4 px-1 pt-2 sm:flex-row">
      <div class="text-stitch-body-sm text-stitch-text-muted">
        Showing <span id="visible-count" class="font-semibold text-stitch-on-surface">{{ visibleCountLabel }}</span> of <span class="font-semibold text-stitch-on-surface">618</span> builders
      </div>
      <nav aria-label="Pagination" class="flex items-center gap-1.5">
        <button type="button" class="rounded-lg px-3 py-1.5 text-stitch-body-sm font-medium text-stitch-text-muted opacity-40" disabled>
          Previous
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg bg-stitch-inverse-surface text-stitch-body-sm font-semibold text-stitch-inverse-on-surface shadow-sm" aria-current="page">
          1
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-stitch-body-sm font-medium text-stitch-text-muted hover:bg-stitch-surface-card hover:text-stitch-on-surface">
          2
        </button>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-stitch-body-sm font-medium text-stitch-text-muted hover:bg-stitch-surface-card hover:text-stitch-on-surface">
          3
        </button>
        <span class="w-7 text-center text-stitch-body-sm text-stitch-text-muted">...</span>
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-stitch-body-sm font-medium text-stitch-text-muted hover:bg-stitch-surface-card hover:text-stitch-on-surface">
          52
        </button>
        <button type="button" class="rounded-lg px-3 py-1.5 text-stitch-body-sm font-medium text-stitch-text-muted hover:bg-stitch-surface-card hover:text-stitch-on-surface">
          Next
        </button>
      </nav>
    </div>
  </div>
</template>
