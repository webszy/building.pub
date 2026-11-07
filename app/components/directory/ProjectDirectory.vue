<script setup lang="ts">
import {
  formatProjectPublishedAt,
  projectCategories,
  projectStages,
  projectSorts,
  type ProjectCategory,
  type ProjectListResponse,
  type ProjectPublic,
  type ProjectSort,
  type ProjectStage,
} from '~~/shared/projects'

const route = useRoute()
const router = useRouter()
const searchInput = ref<HTMLInputElement | null>(null)

const categoryPresentation: Record<ProjectCategory, { icon: string, chip: string }> = {
  'Developer Tools': { icon: 'terminal', chip: 'bg-zinc-100 text-zinc-700' },
  'AI & Agents': { icon: 'smart_toy', chip: 'bg-blue-50 text-blue-800' },
  'Web Apps': { icon: 'web', chip: 'bg-zinc-100 text-zinc-700' },
  'Mobile Apps': { icon: 'smartphone', chip: 'bg-zinc-100 text-zinc-700' },
  Design: { icon: 'draw', chip: 'bg-purple-50 text-purple-700' },
}

const stagePresentation: Record<ProjectStage, { badge: string, dot: string }> = {
  Launched: { badge: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-600' },
  Building: { badge: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  Experiment: { badge: 'bg-purple-50 text-purple-700', dot: 'bg-purple-500' },
}

const categoryChips = [
  { label: 'All', icon: 'apps', value: '' },
  ...projectCategories.map(category => ({
    label: category,
    icon: categoryPresentation[category].icon,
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
  const value = queryString(route.query.category)
  return (projectCategories as readonly string[]).includes(value) ? value as ProjectCategory : ''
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
const projects = computed(() => list.value?.projects ?? [])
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
  return { path: '/directory', query }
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

function builderLabel(project: ProjectPublic): string {
  const [first] = project.builders
  if (!first) return 'Not listed'
  if (project.builders.length === 1) return first.name
  return `${first.name} +${project.builders.length - 1}`
}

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

useSeoMeta({
  title: 'Project Directory',
  description: 'Find projects, tools, and the people behind them.',
})
</script>

<template>
  <div class="mx-auto flex w-full min-w-0 max-w-[1400px] flex-col">
    <div class="pt-4 pb-4">
      <h1 class="font-stitch-headline text-2xl font-bold tracking-tight text-stitch-on-surface">Project Directory</h1>
      <p class="mt-0.5 text-sm text-stitch-text-muted">Find projects, tools, and the people behind them.</p>
    </div>

    <div class="stitch-scroll flex items-center gap-2 overflow-x-auto pb-3 text-stitch-body-sm">
      <button
        v-for="chip in categoryChips"
        :key="chip.label"
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors"
        :class="category === chip.value
          ? 'bg-stitch-primary-container font-semibold text-white shadow-xs'
          : 'border border-stitch-border-subtle bg-stitch-surface-card font-medium text-stitch-on-surface hover:bg-stitch-surface-container-low'"
        :aria-pressed="category === chip.value"
        @click="updateQuery({ category: chip.value || undefined, page: undefined })"
      >
        <span class="material-symbols-outlined text-base" aria-hidden="true">{{ chip.icon }}</span>
        <span>{{ chip.label }}</span>
      </button>
    </div>

    <div class="mb-8 flex flex-col overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-xs">
      <div class="flex flex-col justify-between gap-2.5 bg-stitch-surface-card p-3 xl:flex-row xl:items-center">
        <div class="flex flex-1 flex-wrap items-center gap-2">
          <div class="relative min-w-[280px] flex-1">
            <span class="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg text-stitch-text-muted" aria-hidden="true">search</span>
            <input
              id="project-search-input"
              ref="searchInput"
              v-model="searchDraft"
              type="text"
              class="h-9 w-full rounded-lg border border-stitch-border-subtle bg-stitch-surface-canvas pr-14 pl-9 text-xs text-stitch-on-surface outline-none transition-colors placeholder:text-stitch-text-muted/70 focus:border-zinc-400"
              placeholder="Search projects"
              aria-label="Search projects"
            >
            <span class="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-zinc-100 bg-stitch-surface-card px-1 py-0.5 font-mono text-[10px] text-stitch-text-muted/60">⌘K</span>
          </div>
          <div class="relative">
            <select class="h-9 cursor-pointer appearance-none rounded-lg border border-stitch-border-subtle bg-stitch-surface-canvas pr-7 pl-3 text-xs font-medium text-stitch-on-surface focus:border-zinc-400 focus:ring-0" aria-label="Status" :value="stage || 'all'" @change="onStageChange">
              <option value="all">Status: All</option>
              <option value="Building">Building</option>
              <option value="Launched">Launched</option>
              <option value="Experiment">Experiment</option>
            </select>
            <span class="material-symbols-outlined pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-base text-stitch-text-muted" aria-hidden="true">expand_more</span>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <div class="relative">
            <select class="h-9 cursor-pointer appearance-none rounded-lg border border-stitch-border-subtle bg-stitch-surface-canvas pr-7 pl-3 text-xs font-semibold text-stitch-on-surface focus:border-zinc-400 focus:ring-0" aria-label="Sort" :value="sort" @change="onSortChange">
              <option value="published">Sort: Recently Published</option>
              <option value="name">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </select>
            <span class="material-symbols-outlined pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-base text-stitch-text-muted" aria-hidden="true">sort</span>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 bg-stitch-surface-canvas/60 px-3 py-2 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium text-stitch-text-muted">Showing <strong class="font-semibold text-stitch-on-surface">{{ contentStatus === 'error' ? '—' : total }}</strong> matching projects</span>
          <template v-if="activeFilters.length">
            <span class="mx-1 hidden h-3.5 w-px bg-zinc-300 sm:inline" />
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                v-for="filter in activeFilters"
                :key="`${filter.key}-${filter.label}`"
                class="inline-flex items-center gap-1 rounded-md border border-stitch-border-subtle bg-white py-0.5 pr-1.5 pl-2 text-[11px] font-medium text-stitch-on-surface shadow-2xs"
              >
                <span>{{ filter.label }}</span>
                <button type="button" class="cursor-pointer p-0.5 leading-none text-stitch-text-muted hover:text-stitch-on-surface" :aria-label="`Remove ${filter.label}`" @click="updateQuery({ [filter.key]: undefined, page: undefined })">×</button>
              </span>
            </div>
          </template>
        </div>
        <button type="button" class="inline-flex items-center gap-1 text-[11px] font-medium text-stitch-text-muted transition-colors hover:text-stitch-primary-container" @click="clearAll">
          <span class="material-symbols-outlined text-sm" aria-hidden="true">restart_alt</span>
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
          <div class="border-t border-zinc-200/80 px-4 py-8" aria-hidden="true">
            <div class="h-24 rounded-lg bg-stitch-surface-container-low" />
          </div>
        </template>
      </UiAsyncState>

      <template v-else>
        <div class="w-full overflow-x-auto border-t border-zinc-200/80">
          <table class="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr class="border-b border-zinc-200/80 bg-stitch-surface-canvas/90 text-[11px] tracking-wider text-stitch-text-muted uppercase select-none">
                <th class="w-[38%] px-4 py-2.5 font-semibold" scope="col">Project</th>
                <th class="w-[18%] px-4 py-2.5 font-semibold" scope="col">Builder</th>
                <th class="w-[14%] px-4 py-2.5 font-semibold" scope="col">Category</th>
                <th class="w-[12%] px-4 py-2.5 font-semibold" scope="col">Status</th>
                <th class="w-[12%] px-4 py-2.5 font-semibold" scope="col">Added</th>
                <th class="w-[6%] px-4 py-2.5 text-right font-semibold" scope="col">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-zinc-100 text-stitch-body-sm">
              <tr v-if="projects.length === 0">
                <td class="px-4 py-10 text-center text-sm text-stitch-text-muted" colspan="6">{{ emptyMessage }}</td>
              </tr>
              <tr v-for="project in projects" :key="project.id" class="group transition-colors hover:bg-zinc-50/70">
                <td class="px-4 py-3 align-middle">
                  <div class="flex items-center gap-3">
                    <div class="flex h-[34px] w-[34px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stitch-border-subtle" :class="project.logoUrl ? 'bg-white' : categoryPresentation[project.category].chip">
                      <img v-if="project.logoUrl" :src="project.logoUrl" :alt="`${project.name} logo`" class="h-full w-full object-cover">
                      <span v-else class="material-symbols-outlined text-lg" aria-hidden="true">{{ categoryPresentation[project.category].icon }}</span>
                    </div>
                    <div class="flex min-w-0 flex-col pr-2">
                      <div class="flex items-center gap-2">
                        <a class="truncate font-stitch-headline text-sm font-bold text-stitch-on-surface transition-colors group-hover:text-stitch-primary-container" :href="project.websiteUrl" target="_blank" rel="noopener noreferrer">{{ project.name }}</a>
                        <span v-if="project.kind" class="rounded bg-zinc-100 px-1.5 py-px text-[10px] font-semibold text-zinc-600 uppercase">{{ project.kind }}</span>
                        <span v-if="project.isOpenSource" class="rounded bg-zinc-100 px-1.5 py-px text-[10px] font-semibold text-zinc-600">Open source</span>
                      </div>
                      <p class="max-w-[380px] truncate text-xs text-stitch-text-muted">{{ summary(project) }}</p>
                    </div>
                  </div>
                </td>
                <td class="px-4 py-3 align-middle">
                  <div v-if="project.builders.length" class="flex w-fit items-center gap-2">
                    <img v-if="project.builders[0]?.avatarUrl" :src="project.builders[0].avatarUrl" :alt="project.builders[0].name" class="h-7 w-7 shrink-0 rounded-full border border-zinc-200 object-cover">
                    <span v-else class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-stitch-surface-container-low text-[11px] font-semibold text-stitch-text-muted" aria-hidden="true">{{ project.builders[0]?.name.slice(0, 1) }}</span>
                    <span class="max-w-[130px] truncate text-xs font-medium text-stitch-on-surface">{{ builderLabel(project) }}</span>
                  </div>
                  <span v-else class="text-xs font-medium text-stitch-text-muted">Not listed</span>
                </td>
                <td class="px-4 py-3 align-middle">
                  <span class="inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium" :class="categoryPresentation[project.category].chip">{{ project.category }}</span>
                </td>
                <td class="px-4 py-3 align-middle">
                  <span class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="stagePresentation[project.stage].badge">
                    <span class="mr-1.5 h-1.5 w-1.5 rounded-full" :class="stagePresentation[project.stage].dot" />
                    {{ project.stage }}
                  </span>
                </td>
                <td class="px-4 py-3 align-middle text-xs whitespace-nowrap text-stitch-text-muted">{{ formatProjectPublishedAt(project.publishedAt) }}</td>
                <td class="px-4 py-3 text-right align-middle">
                  <a class="inline-flex h-7 w-7 items-center justify-center rounded-md text-stitch-text-muted transition-colors group-hover:text-stitch-on-surface hover:bg-stitch-surface-canvas" :href="project.websiteUrl" target="_blank" rel="noopener noreferrer" :title="`Visit ${project.name}`" :aria-label="`Visit ${project.name}`">
                    <span class="material-symbols-outlined text-base" aria-hidden="true">arrow_outward</span>
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex flex-col items-center justify-between gap-3 border-t border-zinc-200/80 bg-stitch-surface-canvas/60 px-4 py-3 text-xs sm:flex-row">
          <div class="text-xs text-stitch-text-muted">
            Showing <span class="font-semibold text-stitch-on-surface">{{ rangeLabel }}</span> of <span class="font-semibold text-stitch-on-surface">{{ total }}</span> projects
          </div>
          <nav class="flex items-center gap-1 select-none" aria-label="Pagination">
            <span v-if="page <= 1" class="flex cursor-not-allowed items-center gap-1 rounded-md px-2.5 py-1 text-xs text-stitch-text-muted/40">
              <span class="material-symbols-outlined text-sm" aria-hidden="true">arrow_back</span>
              Previous
            </span>
            <NuxtLink v-else class="flex items-center gap-1 rounded-md border border-stitch-border-subtle bg-white px-2.5 py-1 text-xs font-medium text-stitch-on-surface shadow-2xs transition-colors hover:bg-stitch-surface-canvas" :to="linkQuery({ page: page === 2 ? undefined : String(page - 1) })">
              <span class="material-symbols-outlined text-sm" aria-hidden="true">arrow_back</span>
              Previous
            </NuxtLink>
            <template v-for="(item, index) in pages" :key="item === 'gap' ? `gap-${index}` : item">
              <span v-if="item === 'gap'" class="flex h-7 w-6 items-center justify-center text-xs text-stitch-text-muted">…</span>
              <span
                v-else-if="item === page"
                class="flex h-7 w-7 items-center justify-center rounded-md bg-stitch-on-surface text-xs font-semibold text-stitch-surface-bright shadow-2xs"
                aria-current="page"
              >{{ item }}</span>
              <NuxtLink
                v-else
                class="flex h-7 w-7 items-center justify-center rounded-md border border-stitch-border-subtle bg-white text-xs font-medium text-stitch-on-surface transition-colors hover:bg-stitch-surface-canvas"
                :to="linkQuery({ page: item === 1 ? undefined : String(item) })"
              >{{ item }}</NuxtLink>
            </template>
            <span v-if="pageCount === 0 || page >= pageCount" class="flex cursor-not-allowed items-center gap-1 rounded-md px-2.5 py-1 text-xs text-stitch-text-muted/40">
              Next
              <span class="material-symbols-outlined text-sm" aria-hidden="true">arrow_forward</span>
            </span>
            <NuxtLink v-else class="flex items-center gap-1 rounded-md border border-stitch-border-subtle bg-white px-2.5 py-1 text-xs font-medium text-stitch-on-surface shadow-2xs transition-colors hover:bg-stitch-surface-canvas" :to="linkQuery({ page: String(page + 1) })">
              Next
              <span class="material-symbols-outlined text-sm" aria-hidden="true">arrow_forward</span>
            </NuxtLink>
          </nav>
        </div>
      </template>
    </div>
  </div>
</template>
