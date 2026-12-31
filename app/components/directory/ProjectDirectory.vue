<script setup lang="ts">
import { projectCategoryIcon, stageStyles } from '~/data/project-presentation'
import { categoryLabel } from '~~/shared/directory-products'
import { listGraph } from '~~/shared/geo'
import {
  formatProjectPublishedAt,
  projectCategories,
  projectStages,
  projectSorts,
  type ProjectListResponse,
  type ProjectPublic,
  type ProjectSort,
  type ProjectStage,
} from '~~/shared/projects'

const route = useRoute()
const router = useRouter()
const searchInput = ref<HTMLInputElement | null>(null)

const categoryChips = [
  { label: 'All', icon: 'i-lucide-layout-grid', value: '' },
  ...projectCategories.map(category => ({
    label: category,
    icon: projectCategoryIcon(category),
    value: category,
  })),
]

function queryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parsePage(value: unknown): number {
  const raw = queryString(value)
  if (!/^[1-9]\d*$/.test(raw)) return 1
  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) ? parsed : 1
}

const page = computed(() => parsePage(route.query.page))
const category = computed(() => {
  const label = categoryLabel(queryString(route.query.category))
  return projectCategories.find(category => category === label) ?? ''
})
const stage = computed(() => {
  const value = queryString(route.query.stage)
  return (projectStages as readonly string[]).includes(value) ? value as ProjectStage : ''
})
const sort = computed<ProjectSort>(() => {
  const value = queryString(route.query.sort)
  return (projectSorts as readonly string[]).includes(value) ? value as ProjectSort : 'published'
})
const search = computed(() => queryString(route.query.q).trim())
const searchDraft = ref(queryString(route.query.q))
let searchTimer: ReturnType<typeof setTimeout> | undefined

const requestQuery = computed(() => {
  const query: Record<string, string | number> = {
    page: page.value,
    pageSize: 12,
    sort: sort.value,
  }
  if (category.value) query.category = category.value
  if (stage.value) query.stage = stage.value
  if (search.value && search.value.length <= 80) query.q = search.value
  return query
})

const { data, status, refresh } = await useFetch<ProjectListResponse>('/api/projects', {
  key: 'directory-projects',
  query: requestQuery,
  watch: [requestQuery],
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})

const list = computed(() => data.value?.success ? data.value.data : null)
const projects = computed(() => status.value === 'success' ? list.value?.projects ?? [] : [])
usePublicGraph(() => listGraph('project', projects.value))
const total = computed(() => list.value?.total ?? 0)
const pageCount = computed(() => list.value?.pageCount ?? 0)
const hasFilters = computed(() => Boolean(search.value || category.value || stage.value))
const contentStatus = computed(() => {
  if (status.value !== 'success') return status.value === 'error' ? 'error' : 'loading'
  if (!data.value?.success) return 'error'
  if (total.value === 0) return 'empty'
  return 'ready'
})
const emptyMessage = computed(() => hasFilters.value
  ? 'No projects match these filters.'
  : 'No published projects yet.')
const rangeLabel = computed(() => {
  if (total.value === 0) return '0'
  const start = (page.value - 1) * 12 + 1
  const end = Math.min(page.value * 12, total.value)
  if (start > total.value) return '0'
  return `${start}–${end}`
})

const activeFilters = computed(() => {
  const filters: Array<{ key: 'q' | 'category' | 'stage', label: string }> = []
  if (search.value) filters.push({ key: 'q', label: search.value })
  if (category.value) filters.push({ key: 'category', label: category.value })
  if (stage.value) filters.push({ key: 'stage', label: stage.value })
  return filters
})

function currentQuery(): Record<string, string | undefined> {
  return {
    q: search.value || undefined,
    category: category.value || undefined,
    stage: stage.value || undefined,
    sort: sort.value === 'published' ? undefined : sort.value,
    page: page.value > 1 ? String(page.value) : undefined,
  }
}

function linkQuery(patch: Record<string, string | undefined>) {
  const next = { ...currentQuery(), ...patch }
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(next)) {
    if (value) query[key] = value
  }
  return { path: route.path, query }
}

function updateQuery(patch: Record<string, string | undefined>) {
  return router.replace(linkQuery(patch))
}

function clearAll() {
  clearTimeout(searchTimer)
  searchDraft.value = ''
  return updateQuery({ q: undefined, category: undefined, stage: undefined, sort: undefined, page: undefined })
}

function onStageChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  updateQuery({ stage: value === 'all' ? undefined : value, page: undefined })
}

function onSortChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  updateQuery({ sort: value === 'published' ? undefined : value, page: undefined })
}

function pageItems(current: number, count: number): Array<number | 'gap'> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1)
  const items: Array<number | 'gap'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(count - 1, current + 1)
  if (start > 2) items.push('gap')
  for (let number = start; number <= end; number += 1) items.push(number)
  if (end < count - 1) items.push('gap')
  items.push(count)
  return items
}

const pages = computed(() => pageItems(page.value, pageCount.value))

function summary(project: ProjectPublic): string {
  return project.tagline || project.description || ''
}

watch(() => route.query.q, (value) => {
  const next = queryString(value)
  if (next !== searchDraft.value) searchDraft.value = next
})

watch(searchDraft, (value) => {
  if (value.trim() === search.value) return
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    updateQuery({ q: value.trim() || undefined, page: undefined })
  }, 250)
})

function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchInput.value?.focus()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  window.removeEventListener('keydown', onKeydown)
})

</script>

<template>
  <div class="flex w-full min-w-0 flex-col">
    <div class="pb-4">
      <h1 id="directory-title" class="text-2xl font-bold tracking-tight text-catalog-foreground">Project Directory</h1>
      <p class="mt-0.5 text-sm text-catalog-muted-foreground">Find projects, tools, and the people behind them.</p>
    </div>

    <div class="scrollbar-none flex items-center gap-2 overflow-x-auto pb-3 text-[13px]">
      <button
        v-for="chip in categoryChips"
        :key="chip.label"
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors"
        :class="category === chip.value
          ? 'bp-filter-active bg-catalog-primary font-semibold text-catalog-primary-foreground shadow-xs'
          : 'border border-catalog-border bg-catalog-card font-medium text-catalog-foreground hover:bg-catalog-muted'"
        :aria-pressed="category === chip.value"
        @click="updateQuery({ category: chip.value || undefined, page: undefined })"
      >
        <UIcon :name="chip.icon" class="size-4" aria-hidden="true" />
        <span>{{ chip.label }}</span>
      </button>
    </div>

    <div class="bp-panel mb-8 flex flex-col overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card">
      <div class="flex flex-col justify-between gap-2.5 bg-catalog-card p-3 xl:flex-row xl:items-center">
        <div class="flex flex-1 flex-wrap items-center gap-2">
          <div class="relative min-w-[min(100%,280px)] flex-1">
            <UIcon name="i-lucide-search" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 size-[18px] text-catalog-muted-foreground" aria-hidden="true" />
            <input
              id="project-search-input"
              ref="searchInput"
              v-model="searchDraft"
              type="text"
              class="bp-list-search h-9 w-full rounded-lg border border-catalog-border bg-catalog-background pr-14 pl-9 text-xs text-catalog-foreground outline-none transition-colors placeholder:text-catalog-muted-foreground focus:border-catalog-ring"
              placeholder="Search projects"
              aria-label="Search projects"
            >
            <span class="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-catalog-border bg-catalog-card px-1 py-0.5 font-mono text-[10px] text-catalog-muted-foreground">⌘K</span>
          </div>
          <div class="relative">
            <select class="h-9 cursor-pointer appearance-none rounded-lg border border-catalog-border bg-catalog-background pr-7 pl-3 text-xs font-medium text-catalog-foreground focus:border-catalog-ring focus:ring-0" aria-label="Status" :value="stage || 'all'" @change="onStageChange">
              <option value="all">Status: All</option>
              <option value="Building">Building</option>
              <option value="Launched">Launched</option>
              <option value="Experiment">Experiment</option>
            </select>
            <UIcon name="i-lucide-chevron-down" class="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 size-4 text-catalog-muted-foreground" aria-hidden="true" />
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <div class="relative">
            <select class="h-9 cursor-pointer appearance-none rounded-lg border border-catalog-border bg-catalog-background pr-7 pl-3 text-xs font-semibold text-catalog-foreground focus:border-catalog-ring focus:ring-0" aria-label="Sort" :value="sort" @change="onSortChange">
              <option value="published">Sort: Recently Published</option>
              <option value="name">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </select>
            <UIcon name="i-lucide-arrow-up-down" class="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 size-4 text-catalog-muted-foreground" aria-hidden="true" />
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-catalog-border bg-catalog-background/60 px-3 py-2 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium text-catalog-muted-foreground">Showing <strong class="font-semibold text-catalog-foreground">{{ contentStatus === 'error' ? '—' : total }}</strong> matching projects</span>
          <template v-if="activeFilters.length">
            <span class="mx-1 hidden h-3.5 w-px bg-catalog-border sm:inline" />
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                v-for="filter in activeFilters"
                :key="`${filter.key}-${filter.label}`"
                class="inline-flex items-center gap-1 rounded-md border border-catalog-border bg-catalog-card py-0.5 pr-1.5 pl-2 text-[11px] font-medium text-catalog-foreground shadow-2xs"
              >
                <span>{{ filter.label }}</span>
                <button type="button" class="cursor-pointer p-0.5 leading-none text-catalog-muted-foreground hover:text-catalog-foreground" :aria-label="`Remove ${filter.label}`" @click="updateQuery({ [filter.key]: undefined, page: undefined })">×</button>
              </span>
            </div>
          </template>
        </div>
        <button type="button" class="inline-flex items-center gap-1 text-[11px] font-medium text-catalog-muted-foreground transition-colors hover:text-catalog-primary" @click="clearAll">
          <UIcon name="i-lucide-rotate-ccw" class="size-3.5" aria-hidden="true" />
          <span>Clear All</span>
        </button>
      </div>

      <UiAsyncState
        v-if="contentStatus === 'loading' || contentStatus === 'error'"
        :status="contentStatus"
        loading-label="Loading projects"
        error-title="Projects could not be loaded"
        error-description="The project list is temporarily unavailable."
        retry-label="Try again"
        @retry="refresh()"
      >
        <template #loading>
          <div class="border-t border-catalog-border px-4 py-8" aria-hidden="true">
            <div class="h-24 rounded-lg bg-catalog-muted" />
          </div>
        </template>
      </UiAsyncState>

      <template v-else>
        <div class="w-full overflow-x-auto border-t border-catalog-border">
          <table aria-labelledby="directory-title" class="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr class="border-b border-catalog-border bg-catalog-background/90 text-[11px] tracking-wider text-catalog-muted-foreground uppercase select-none">
                <th class="w-[38%] px-4 py-2.5 font-semibold" scope="col">Project</th>
                <th class="w-[18%] px-4 py-2.5 font-semibold" scope="col">Builder</th>
                <th class="w-[14%] px-4 py-2.5 font-semibold" scope="col">Category</th>
                <th class="w-[12%] px-4 py-2.5 font-semibold" scope="col">Status</th>
                <th class="w-[12%] px-4 py-2.5 font-semibold" scope="col">Added</th>
                <th class="w-[6%] px-4 py-2.5 text-right font-semibold" scope="col">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-catalog-border text-[13px]">
              <tr v-if="projects.length === 0">
                <td class="px-4 py-10 text-center text-sm text-catalog-muted-foreground" colspan="6">{{ emptyMessage }}</td>
              </tr>
              <tr v-for="project in projects" :key="project.id" class="group transition-colors hover:bg-catalog-muted/70">
                <td class="px-4 py-3 align-middle">
                  <div class="flex items-center gap-3">
                    <div class="flex h-[34px] w-[34px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-catalog-border" :class="project.logoUrl ? 'bg-catalog-card' : 'bg-catalog-accent text-catalog-primary'">
                      <img v-if="project.logoUrl" :src="project.logoUrl" :alt="`${project.name} logo`" class="h-full w-full object-cover">
                      <UIcon v-else :name="projectCategoryIcon(project.category)" class="size-[18px]" aria-hidden="true" />
                    </div>
                    <div class="flex min-w-0 flex-col pr-2">
                      <div class="flex items-center gap-2">
                        <NuxtLink class="truncate text-sm font-bold text-catalog-foreground transition-colors group-hover:text-catalog-primary" :to="`/product/${project.slug}`">{{ project.name }}</NuxtLink>
                        <span v-if="project.kind" class="rounded bg-catalog-muted px-1.5 py-px text-[10px] font-semibold text-catalog-muted-foreground uppercase">{{ project.kind }}</span>
                        <span v-if="project.isOpenSource" class="rounded bg-catalog-muted px-1.5 py-px text-[10px] font-semibold text-catalog-muted-foreground">Open source</span>
                      </div>
                      <p class="max-w-[380px] truncate text-xs text-catalog-muted-foreground">{{ summary(project) }}</p>
                    </div>
                  </div>
                </td>
                <td class="px-4 py-3 align-middle">
                  <div v-if="project.builders.length" class="space-y-1">
                    <NuxtLink v-for="builder in project.builders" :key="builder.id" :to="`/builder/${builder.slug}`" class="flex w-fit items-center gap-2 text-catalog-foreground hover:text-catalog-primary">
                      <img v-if="builder.avatarUrl" :src="builder.avatarUrl" alt="" class="h-7 w-7 shrink-0 rounded-full border border-catalog-border object-cover">
                      <span v-else class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-catalog-border bg-catalog-muted text-[11px] font-semibold text-catalog-muted-foreground" aria-hidden="true">{{ builder.name.slice(0, 1) }}</span>
                      <span class="max-w-[130px] truncate text-xs font-medium">{{ builder.name }}</span>
                    </NuxtLink>
                  </div>
                  <span v-else class="text-xs font-medium text-catalog-muted-foreground">Not listed</span>
                </td>
                <td class="px-4 py-3 align-middle">
                  <span class="inline-flex items-center rounded-full bg-catalog-accent px-2 py-0.5 text-[11px] font-medium text-catalog-accent-foreground">{{ project.category }}</span>
                </td>
                <td class="px-4 py-3 align-middle">
                  <span class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="stageStyles[project.stage].badge">
                    <span class="mr-1.5 h-1.5 w-1.5 rounded-full" :class="stageStyles[project.stage].dot" />
                    {{ project.stage }}
                  </span>
                </td>
                <td class="px-4 py-3 align-middle text-xs whitespace-nowrap text-catalog-muted-foreground">
                  <time v-if="project.publishedAt" :datetime="project.publishedAt">{{ formatProjectPublishedAt(project.publishedAt) }}</time>
                </td>
                <td class="px-4 py-3 text-right align-middle">
                  <a class="inline-flex h-7 w-7 items-center justify-center rounded-md text-catalog-muted-foreground transition-colors group-hover:text-catalog-foreground hover:bg-catalog-background" :href="project.websiteUrl" target="_blank" rel="noopener noreferrer" :title="`Visit ${project.name}`" :aria-label="`Visit ${project.name}`" :data-outbound="project.id" :data-slug="project.slug">
                    <UIcon name="i-lucide-arrow-up-right" class="size-4" aria-hidden="true" />
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex flex-col items-center justify-between gap-3 border-t border-catalog-border bg-catalog-background/60 px-4 py-3 text-xs sm:flex-row">
          <div class="text-xs text-catalog-muted-foreground">
            Showing <span class="font-semibold text-catalog-foreground">{{ rangeLabel }}</span> of <span class="font-semibold text-catalog-foreground">{{ total }}</span> projects
          </div>
          <nav class="flex items-center gap-1 select-none" aria-label="Pagination">
            <span v-if="page <= 1" class="flex cursor-not-allowed items-center gap-1 rounded-md px-2.5 py-1 text-xs text-catalog-muted-foreground">
              <UIcon name="i-lucide-arrow-left" class="size-3.5" aria-hidden="true" />
              Previous
            </span>
            <NuxtLink v-else class="flex items-center gap-1 rounded-md border border-catalog-border bg-catalog-card px-2.5 py-1 text-xs font-medium text-catalog-foreground shadow-2xs transition-colors hover:bg-catalog-background" :to="linkQuery({ page: page === 2 ? undefined : String(page - 1) })">
              <UIcon name="i-lucide-arrow-left" class="size-3.5" aria-hidden="true" />
              Previous
            </NuxtLink>
            <template v-for="(item, index) in pages" :key="item === 'gap' ? `gap-${index}` : item">
              <span v-if="item === 'gap'" class="flex h-7 w-6 items-center justify-center text-xs text-catalog-muted-foreground">…</span>
              <span
                v-else-if="item === page"
                class="bp-filter-active flex h-7 w-7 items-center justify-center rounded-md bg-catalog-primary text-xs font-semibold text-catalog-primary-foreground shadow-2xs"
                aria-current="page"
              >{{ item }}</span>
              <NuxtLink
                v-else
                class="flex h-7 w-7 items-center justify-center rounded-md border border-catalog-border bg-catalog-card text-xs font-medium text-catalog-foreground transition-colors hover:bg-catalog-background"
                :to="linkQuery({ page: item === 1 ? undefined : String(item) })"
              >{{ item }}</NuxtLink>
            </template>
            <span v-if="pageCount === 0 || page >= pageCount" class="flex cursor-not-allowed items-center gap-1 rounded-md px-2.5 py-1 text-xs text-catalog-muted-foreground">
              Next
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </span>
            <NuxtLink v-else class="flex items-center gap-1 rounded-md border border-catalog-border bg-catalog-card px-2.5 py-1 text-xs font-medium text-catalog-foreground shadow-2xs transition-colors hover:bg-catalog-background" :to="linkQuery({ page: String(page + 1) })">
              Next
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </NuxtLink>
          </nav>
        </div>
      </template>
    </div>
  </div>
</template>
