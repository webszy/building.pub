<script setup lang="ts">
import ProjectCard from '~/components/home/ProjectCard.vue'
import type { ProjectListResponse } from '~~/shared/projects'

const { data, status, refresh } = await useFetch<ProjectListResponse>('/api/projects', {
  key: 'home-projects',
  query: { sort: 'published', page: 1, pageSize: 12 },
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})

const projects = computed(() => data.value?.success ? data.value.data.projects : [])
const contentStatus = computed(() => {
  if (status.value !== 'success') return status.value === 'error' ? 'error' : 'loading'
  if (!data.value?.success) return 'error'
  if (projects.value.length === 0) return 'empty'
  return 'ready'
})
</script>

<template>
  <section class="flex w-full min-w-0 flex-col gap-4">
    <div class="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
      <div>
        <h2 class="font-stitch-headline text-stitch-headline-md font-bold tracking-tight text-stitch-on-surface">Discover Projects</h2>
        <p class="text-stitch-body-sm text-stitch-text-muted">Explore what independent builders are creating.</p>
      </div>
      <NuxtLink class="inline-flex shrink-0 items-center gap-1 text-stitch-body-sm font-semibold text-stitch-primary-container transition-colors hover:text-stitch-accent-warm-deep" to="/directory">
        <span>View full Directory</span>
        <span class="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span>
      </NuxtLink>
    </div>
    <UiAsyncState
      :status="contentStatus"
      loading-label="Loading projects"
      empty-title="No published projects yet"
      empty-description="Published projects will show up here."
      error-title="Projects could not be loaded"
      error-description="The project list is temporarily unavailable."
      retry-label="Try again"
      @retry="refresh()"
    >
      <template #loading>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          <div v-for="item in 4" :key="item" class="h-64 rounded-xl border border-stitch-border-subtle bg-stitch-surface-container-low" />
        </div>
      </template>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ProjectCard v-for="project in projects" :key="project.id" :project="project" />
      </div>
    </UiAsyncState>
  </section>
</template>
