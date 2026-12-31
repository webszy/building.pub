<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useFetch, useRoute, useRouter } from '#imports'
import { BUILDER_PAGE_SIZE, BUILDER_SEARCH_MAX, builderSorts, type BuilderDirectoryResponse } from '~~/shared/builders'
import { listGraph } from '~~/shared/geo'
import { builderCover, builderFilters, profileLinks, visibleProjectLimit } from '~/data/builders'
import { observeBuilderCards } from '~/utils/builder-masonry'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const route = useRoute()
const router = useRouter()
const query = computed(() => {
  const { q, type, sort, page } = route.query
  const number = typeof page === 'string' ? Number(page) : 1
  return {
    view: 'directory',
    q: typeof q === 'string' ? q.trim().slice(0, BUILDER_SEARCH_MAX) : '',
    type: builderFilters.find(item => item.value === type)?.value ?? 'all',
    sort: builderSorts.find(value => value === sort) ?? 'recent',
    page: Number.isSafeInteger(number) && number > 0 ? number : 1,
  }
})

const { data, status, refresh } = await useFetch<BuilderDirectoryResponse>('/api/builders', {
  key: 'builders-directory',
  query,
  retry: 0,
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})
const list = computed(() => status.value === 'success' && data.value?.success ? data.value.data : null)
const visibleBuilders = computed(() => list.value?.builders ?? [])
const page = computed(() => list.value?.page ?? query.value.page)
const offset = computed(() => (page.value - 1) * BUILDER_PAGE_SIZE)
const filtered = computed(() => Boolean(query.value.q || query.value.type !== 'all'))
const contentStatus = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'loading'
  if (!list.value) return 'error'
  return list.value.total ? 'ready' : 'empty'
})
const visibleCountLabel = computed(() => {
  const length = visibleBuilders.value.length
  return length === 1 ? String(offset.value + 1) : `${offset.value + 1}–${offset.value + length}`
})

const search = ref(query.value.q)
const searchInput = ref<HTMLInputElement | null>(null)
const toolbar = ref<HTMLElement | null>(null)
const wall = ref<HTMLElement | null>(null)
// A failed image request before hydration would bypass UAvatar's error handler.
const imagesReady = ref(false)
onMounted(() => { imagesReady.value = true })
const expanded = ref(new Set<string>())
let searchTimer: ReturnType<typeof setTimeout> | undefined

function navigate(changes: { type?: string, sort?: string, page?: string }, replace = false) {
  clearTimeout(searchTimer)
  const next = { ...route.query, q: search.value.trim() || undefined, page: undefined, ...changes }
  const target = { path: route.path, query: next, hash: route.hash }
  return replace ? router.replace(target) : router.push(target)
}

function changeSort(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  navigate({ sort: value === 'recent' ? undefined : value })
}

function changePage(number: number) {
  toolbar.value?.scrollIntoView({ block: 'start' })
  navigate({ page: number > 1 ? String(number) : undefined })
}

function clearSearch(reset = false) {
  search.value = ''
  navigate(reset ? { type: undefined, sort: undefined } : {}, true)
  searchInput.value?.focus()
}

watch(search, (value) => {
  clearTimeout(searchTimer)
  if (value.trim() !== query.value.q) searchTimer = setTimeout(() => navigate({}, true), 250)
})
watch(query, (value) => {
  clearTimeout(searchTimer)
  if (value.q !== search.value.trim()) search.value = value.q
  expanded.value.clear()
})
onBeforeUnmount(() => clearTimeout(searchTimer))

watch([wall, visibleBuilders], ([element], _, onCleanup) => {
  if (!element) return
  const disconnect = observeBuilderCards(element)
  if (disconnect) onCleanup(disconnect)
}, { flush: 'post' })

function toggleProjects(id: string) {
  if (expanded.value.has(id)) expanded.value.delete(id)
  else expanded.value.add(id)
}

function moreLabel(count: number) {
  const extra = count - visibleProjectLimit
  return `Show ${extra} more ${extra === 1 ? 'project' : 'projects'}`
}

usePageMeta(seo.pages.builders)
usePublicGraph(() => listGraph('builder', visibleBuilders.value))
</script>

<template>
  <div class="builders-directory mx-auto w-full max-w-[1340px] min-w-0 pb-10 text-catalog-foreground">
    <header class="intro">
      <h1 id="builders-title">Meet the <em>Builders</em></h1>
      <p>Discover the people and teams behind the projects.</p>
    </header>

    <div ref="toolbar" class="toolbar">
      <div role="group" aria-label="Builder type" class="filters">
        <button
          v-for="item in builderFilters"
          :key="item.value"
          type="button"
          :data-filter="item.value"
          :aria-pressed="query.type === item.value"
          @click="navigate({ type: item.value === 'all' ? undefined : item.value })"
        >
          {{ item.label }}
        </button>
      </div>
      <div class="tools">
        <div class="search-box">
          <UIcon name="i-lucide-search" class="size-[19px] shrink-0" aria-hidden="true" />
          <input
            id="builder-search"
            ref="searchInput"
            v-model="search"
            type="text"
            :maxlength="BUILDER_SEARCH_MAX"
            class="w-full min-w-0 outline-none placeholder:text-catalog-muted-foreground"
            placeholder="Search builders"
            aria-label="Search builders by name, slug, type or headline"
          >
          <button
            v-if="search"
            id="clear-search"
            type="button"
            class="-mr-2 grid size-8 shrink-0 place-items-center rounded-full hover:bg-catalog-accent"
            aria-label="Clear search"
            @click="clearSearch()"
          >
            <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
          </button>
        </div>
        <div class="relative shrink-0">
          <label class="sr-only" for="builder-sort">Sort by</label>
          <select
            id="builder-sort"
            :value="query.sort"
            class="cursor-pointer appearance-none"
            @change="changeSort"
          >
            <option value="recent">Recently listed</option>
            <option value="name-asc">Name A–Z</option>
            <option value="name-desc">Name Z–A</option>
            <option value="projects">Most projects</option>
          </select>
          <UIcon name="i-lucide-chevron-down" class="pointer-events-none absolute top-1/2 right-3 size-[18px] -translate-y-1/2" aria-hidden="true" />
        </div>
      </div>
    </div>

    <UiAsyncState
      :status="contentStatus"
      loading-label="Loading builders…"
      error-title="Couldn’t load builders"
      retry-label="Try Again"
      @retry="refresh()"
    >
      <template #empty>
        <UEmpty
          :title="filtered ? 'No builders found' : 'No public builders yet'"
          :description="filtered ? 'Try another search or remove a filter.' : undefined"
        >
          <template v-if="filtered" #actions>
            <UButton id="reset-filters" color="neutral" variant="outline" @click="clearSearch(true)">
              Reset all filters
            </UButton>
          </template>
        </UEmpty>
      </template>

      <ul ref="wall" class="wall" aria-labelledby="builders-title">
        <li v-for="builder in visibleBuilders" :key="builder.id" class="builder-card">
          <img
            :src="builderCover(builder.slug)"
            width="1032"
            height="390"
            alt=""
            class="block aspect-[2.67] h-auto w-full bg-catalog-accent object-cover"
          >
          <div class="inside">
            <div class="avatar-line">
              <NuxtLink :to="`/builder/${builder.slug}`" class="portrait" :aria-label="builder.name">
                <UAvatar
                  :src="imagesReady && builder.avatarUrl || undefined"
                  :alt="builder.name"
                  class="size-24 bg-catalog-accent text-2xl"
                  :ui="{ fallback: 'text-catalog-primary' }"
                />
              </NuxtLink>
              <a
                v-for="link in profileLinks(builder)"
                :key="link.title"
                class="social"
                :href="link.href"
                target="_blank"
                rel="noopener noreferrer"
                :title="link.title"
                :aria-label="`${builder.name} · ${link.title}`"
              >
                <UIcon :name="link.icon" class="size-[22px]" aria-hidden="true" />
              </a>
            </div>
            <div class="flex flex-wrap items-baseline gap-x-3">
              <h2 class="min-w-0">
                <NuxtLink :to="`/builder/${builder.slug}`" class="hover:text-catalog-primary">{{ builder.name }}</NuxtLink>
              </h2>
              <span v-if="builder.type" class="text-catalog-muted-foreground">{{ builder.type }}</span>
            </div>
            <p v-if="builder.headline || builder.bio" class="summary">{{ builder.headline || builder.bio }}</p>

            <div v-if="builder.projects.length" class="portfolio">
              <ul :id="`works-${builder.slug}`" :aria-label="`Projects by ${builder.name}`">
                <li
                  v-for="project in builder.projects.slice(0, expanded.has(builder.id) ? undefined : visibleProjectLimit)"
                  :key="project.id"
                >
                  <NuxtLink class="work" :to="`/product/${project.slug}`">
                    <UAvatar
                      :src="imagesReady && project.logoUrl || undefined"
                      :alt="project.name"
                      aria-hidden="true"
                      class="size-10 rounded-[10px] bg-catalog-accent text-sm"
                      :ui="{ fallback: 'text-catalog-accent-foreground' }"
                    />
                    <span class="min-w-0">{{ project.name }}</span>
                    <UIcon name="i-lucide-arrow-right" class="ml-auto size-[22px] shrink-0" aria-hidden="true" />
                  </NuxtLink>
                </li>
              </ul>
              <button
                v-if="builder.projects.length > visibleProjectLimit"
                type="button"
                class="flex min-h-10 w-full items-center justify-center gap-1 text-[15px] font-semibold text-catalog-primary hover:underline"
                :aria-controls="`works-${builder.slug}`"
                :aria-expanded="expanded.has(builder.id)"
                @click="toggleProjects(builder.id)"
              >
                {{ expanded.has(builder.id) ? 'Show fewer' : moreLabel(builder.projects.length) }}
                <UIcon :name="expanded.has(builder.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </li>
      </ul>

      <div v-if="list" class="mt-6 flex flex-col items-center justify-between gap-4 px-1 sm:flex-row">
        <p class="text-[13px] text-catalog-muted-foreground" aria-live="polite">
          Showing <span id="visible-count" class="font-semibold text-catalog-foreground">{{ visibleCountLabel }}</span> of <span class="font-semibold text-catalog-foreground">{{ list.total }}</span> {{ list.total === 1 ? 'builder' : 'builders' }}
        </p>
        <nav v-if="list.total > BUILDER_PAGE_SIZE" aria-label="Pagination" class="flex items-center gap-2">
          <UButton color="neutral" variant="ghost" :disabled="page === 1" @click="changePage(page - 1)">Previous</UButton>
          <span aria-current="page" class="bp-filter-active rounded-lg bg-catalog-primary px-3 py-2 text-sm text-catalog-primary-foreground">{{ page }}</span>
          <UButton color="neutral" variant="ghost" :disabled="offset + BUILDER_PAGE_SIZE >= list.total" @click="changePage(page + 1)">Next</UButton>
        </nav>
      </div>
    </UiAsyncState>
  </div>
</template>
<style scoped>
.builders-directory {
  container: builders / inline-size;
  letter-spacing: -0.025em;
}

.builders-directory :is(button, a, select):focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.intro { padding-inline: 12px; }
.intro h1 {
  font-size: clamp(2.45rem, 3.45vw, 3rem);
  font-weight: 755;
  line-height: 1.13;
  letter-spacing: -0.043em;
}

.intro em {
  position: relative;
  display: inline-block;
  font: italic 400 1.06em/1.2 var(--font-catalog-serif);
  letter-spacing: -0.045em;
}

.intro em::after {
  content: "";
  position: absolute;
  inset: auto 0 -0.065em;
  height: 0.18em;
  background: url("/media/builders/underline.webp") center / 100% 100% no-repeat;
  mix-blend-mode: multiply;
}

:root[data-theme="dark"] .intro em::after {
  filter: invert(1) hue-rotate(180deg);
  mix-blend-mode: screen;
}

.intro p {
  margin-top: 4px;
  font-size: 1.1rem;
  color: var(--muted-foreground);
}

.toolbar, .filters, .tools, .search-box, .avatar-line, .work {
  display: flex;
  align-items: center;
}

.toolbar {
  justify-content: space-between;
  margin: 19px 1px 27px 7px;
  scroll-margin-top: 12px;
  gap: 16px;
}

.filters {
  flex-wrap: wrap;
  column-gap: clamp(8px, 1.7cqi, 22px);
}

.filters button {
  padding: 10px 7px 8px;
  border-bottom: 2px solid transparent;
  font-size: 0.96rem;
  line-height: 22px;
  font-weight: 490;
}

.filters button:hover, .filters [aria-pressed="true"] { color: var(--primary); }
.filters [aria-pressed="true"] {
  font-weight: 675;
  border-color: currentColor;
}

.tools { gap: 16px; }
.search-box, .tools select {
  height: 38px;
  padding-inline: 14px;
  gap: 10px;
  background: var(--card);
  border: 1px solid var(--input);
  border-radius: 20px;
  font-size: 0.96rem;
}

.search-box { width: clamp(218px, 22cqi + 40px, 320px); }
.search-box:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--sidebar-accent);
}

.tools select {
  min-width: 159px;
  padding-right: 36px;
  font-weight: 500;
}

.wall {
  --columns: 3;
  --gap: 20px;
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  gap: var(--gap);
  align-items: start;
  overflow-anchor: none;
}

.wall[data-masonry] { display: block; }
.wall[data-masonry] > li {
  position: absolute;
  width: calc((100% + var(--gap)) / var(--columns) - var(--gap));
}

.builder-card {
  min-width: 0;
  border: 1px solid var(--input);
  background: var(--card);
  border-radius: 18px;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.builder-card:focus-within, .builder-card:hover {
  border-color: color-mix(in srgb, var(--brand) 44%, var(--border));
}

.inside { padding: 0 19px 9px; }
.avatar-line {
  position: relative;
  height: 49px;
  margin-right: -6px;
  gap: 2px;
}

.portrait {
  display: flex;
  align-self: flex-end;
  flex-shrink: 0;
  margin: 0 auto 1px -4px;
  border-radius: 50%;
  border: 4px solid var(--card);
  background: var(--card);
}

.social {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
}

.builder-card h2 {
  font-size: clamp(1.43rem, 1.85vw, 1.57rem);
  line-height: 1.28;
  font-weight: 750;
  letter-spacing: -0.04em;
}

.summary { margin-top: 1px; line-height: 1.45; }
.portfolio {
  border-top: 1px solid var(--border);
  margin-top: 13px;
  padding-top: 3px;
}

.work {
  min-height: 54px;
  margin-inline: -6px;
  gap: 13px;
  padding: 6px 7px;
  border-radius: 10px;
  font-size: 1.08rem;
  font-weight: 680;
}

.social:hover, .work:hover, .work:focus-visible {
  color: var(--primary);
  background: var(--sidebar-accent);
}

@container builders (width <= 988px) {
  .wall { --columns: 2; --gap: 18px; }
  .intro { padding-left: 0; }
  .toolbar { margin-inline: 0; }
  .filters { column-gap: 8px; }
  .tools { gap: 10px; }
  .search-box { width: 190px; }
}

@container builders (width <= 845px) {
  .toolbar { flex-direction: column; align-items: stretch; gap: 11px; margin-block: 20px 19px; }
  .tools { order: -1; }
  .search-box { flex: 1; width: auto; min-width: 0; }
  .filters { column-gap: 15px; }
}

@container builders (width <= 640px) {
  .wall { --columns: 1; }
  .intro { padding-inline: 4px; }
  .intro h1 { font-size: clamp(1.78rem, 8.8cqi, 2.5rem); }
  .intro p { font-size: 1rem; margin-top: 8px; }
  .toolbar { gap: 8px; margin-block: 19px 17px; }
  .filters { column-gap: 1px; justify-content: space-between; }
  .filters button { font-size: 0.875rem; letter-spacing: -0.035em; padding: 9px 3px 8px; }
  .tools { gap: 8px; }
  .search-box, .tools select { height: 41px; }
  .tools select { min-width: 0; padding-left: 10px; padding-right: 30px; font-size: 0.875rem; }
  .search-box { padding-inline: 10px; gap: 6px; }
  .search-box input { font-size: 1rem; }
}

@container builders (width < 355px) {
  .filters { justify-content: flex-start; column-gap: 5px; }
  .inside { padding-inline: 14px; }
  .portrait :deep([data-slot="root"]) { width: 82px; height: 82px; }
  .search-box input::placeholder { font-size: 0.82rem; }
  .tools select { padding-left: 9px; font-size: 0.8rem; }
}
</style>
