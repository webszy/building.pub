<script setup lang="ts">
import { nextTick, ref, shallowRef, watch } from 'vue'
import { useSiteChrome } from '#imports'
import { PROJECT_SEARCH_MAX, type ProjectListResponse, type ProjectPublic } from '~~/shared/projects'

const { searchOpen, searchQuery, closeSearch } = useSiteChrome()
const input = ref<HTMLInputElement | null>(null)

const results = shallowRef<ProjectPublic[]>([])
const state = ref<'loading' | 'error' | 'ready'>('ready')

watch([searchOpen, searchQuery], ([open, query], _, onCleanup) => {
  results.value = []
  if (!open) return
  state.value = 'loading'
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const response = await $fetch<ProjectListResponse>('/api/projects', {
        query: { q: query.trim(), pageSize: 8 }, signal: controller.signal, retry: 0,
      })
      if (controller.signal.aborted) return
      if (response.success) results.value = response.data.projects
      state.value = response.success ? 'ready' : 'error'
    } catch {
      if (!controller.signal.aborted) state.value = 'error'
    }
  }, 200)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true })

watch(searchOpen, async (open) => {
  if (!open) return
  await nextTick()
  input.value?.focus()
})

function openProduct(slug: string) {
  closeSearch()
  return navigateTo(`/product/${slug}`)
}
</script>

<template>
  <div v-if="searchOpen" class="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
    <button type="button" class="absolute inset-0 bg-black/40" aria-label="Close search" @click="closeSearch" />
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search products"
      class="border-catalog-border bg-catalog-popover text-catalog-popover-foreground relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
    >
      <div class="border-catalog-border flex items-center gap-2 border-b px-4">
        <UIcon name="i-lucide-search" class="text-catalog-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <input
          ref="input"
          v-model="searchQuery"
          type="search"
          :maxlength="PROJECT_SEARCH_MAX"
          placeholder="Search products…"
          class="placeholder:text-catalog-muted-foreground h-12 w-full bg-transparent text-sm outline-none"
        >
        <button type="button" class="text-catalog-muted-foreground hover:text-catalog-foreground text-xs" @click="closeSearch">Esc</button>
      </div>
      <ul v-if="results.length" class="max-h-[50vh] overflow-y-auto p-2">
        <li v-for="tool in results" :key="tool.slug">
          <button
            type="button"
            class="hover:bg-catalog-accent flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
            :data-search-project="tool.slug"
            @click="openProduct(tool.slug)"
          >
            <span class="border-catalog-border/60 grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg border">
              <img v-if="tool.logoUrl" :src="tool.logoUrl" alt="" width="32" height="32" class="size-8 object-cover">
              <UIcon v-else name="i-lucide-shapes" class="text-catalog-muted-foreground size-4" aria-hidden="true" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-semibold">{{ tool.name }}</span>
              <span class="text-catalog-muted-foreground block truncate text-xs">{{ tool.category }}</span>
            </span>
          </button>
        </li>
      </ul>
      <p v-else role="status" class="text-catalog-muted-foreground px-4 py-8 text-center text-sm">
        {{ state === 'loading' ? 'Searching…' : state === 'error' ? 'Couldn’t load projects. Please try again.' : 'No products match that search.' }}
      </p>
    </div>
  </div>
</template>
