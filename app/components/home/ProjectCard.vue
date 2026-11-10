<script setup lang="ts">
import type { ProjectPublic, ProjectStage } from '~~/shared/projects'

const props = defineProps<{
  project: ProjectPublic
}>()

const stageClass: Record<ProjectStage, string> = {
  Building: 'text-stitch-accent-warm-deep',
  Launched: 'text-emerald-700',
  Experiment: 'text-stitch-tertiary',
}

const summary = computed(() => props.project.tagline || props.project.description || '')
const builder = computed(() => props.project.builders[0])
const builderLabel = computed(() => {
  const [first] = props.project.builders
  if (!first) return 'Not listed'
  if (props.project.builders.length === 1) return first.name
  return `${first.name} +${props.project.builders.length - 1}`
})
</script>

<template>
  <article class="group relative flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border border-stitch-border-subtle bg-stitch-surface-card p-3 transition-all duration-200 hover:border-stitch-primary-container/40 hover:shadow-md">
    <NuxtLink
      :to="`/product/${project.slug}`"
      :aria-label="`View ${project.name} details`"
      class="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    />
    <div>
      <div class="relative mb-2.5 aspect-[16/10] w-full overflow-hidden rounded-lg border border-stitch-border-subtle/50" :class="project.previewImageUrl ? '' : 'bg-stitch-surface-container-low'">
        <img
          v-if="project.previewImageUrl"
          :src="project.previewImageUrl"
          :alt="project.name"
          class="h-full w-full object-contain object-center"
        >
        <div v-else class="flex h-full flex-col justify-end gap-1 p-2">
          <div class="grid h-8 w-full grid-cols-5 overflow-hidden rounded shadow-sm">
            <span class="h-full bg-[#1b1b1e]" />
            <span class="h-full bg-[#9d4300]" />
            <span class="h-full bg-[#f97316]" />
            <span class="h-full bg-[#cde5ff]" />
            <span class="h-full bg-[#4b41e1]" />
          </div>
        </div>
        <span class="absolute top-2 right-2 rounded bg-stitch-surface-card/90 px-2 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur" :class="stageClass[project.stage]">
          {{ project.stage }}
        </span>
      </div>
      <div class="mb-1 flex items-center justify-between gap-1">
        <h3 class="min-w-0 truncate font-stitch-headline text-base font-bold text-stitch-on-surface transition-colors group-hover:text-stitch-primary-container">{{ project.name }}</h3>
        <span class="shrink-0 rounded bg-stitch-surface-container-low px-1.5 py-0.5 text-[10px] font-medium text-stitch-text-muted">{{ project.category }}</span>
      </div>
      <p class="mb-3 line-clamp-2 text-stitch-body-sm leading-snug text-stitch-text-muted">{{ summary }}</p>
    </div>
    <div class="flex items-center justify-between border-t border-stitch-border-subtle pt-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <img v-if="builder?.avatarUrl" :src="builder.avatarUrl" :alt="builder.name" class="h-5 w-5 shrink-0 rounded-full object-cover">
        <span v-else-if="builder" class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stitch-surface-container-low text-[10px] font-semibold text-stitch-text-muted" aria-hidden="true">{{ builder.name.slice(0, 1) }}</span>
        <span class="truncate text-[12px] font-medium" :class="builder ? 'text-stitch-on-surface' : 'text-stitch-text-muted'">{{ builderLabel }}</span>
      </div>
      <a class="relative z-20 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-stitch-text-muted transition-colors hover:text-stitch-primary-container" :href="project.websiteUrl" target="_blank" rel="noopener noreferrer" :aria-label="`Open ${project.name} website in a new tab`">
        <span>Open</span>
        <span class="material-symbols-outlined text-base" aria-hidden="true">arrow_outward</span>
      </a>
    </div>
  </article>
</template>
