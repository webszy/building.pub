<script setup lang="ts">
import type { DiscoverProject } from '~~/shared/discover'

const props = defineProps<{
  projects: DiscoverProject[]
  error: boolean
  loading: boolean
  hasMore: boolean
}>()
const emit = defineEmits<{ hide: [id: string], loadMore: [], reset: [] }>()
const sentinel = ref<HTMLElement | null>(null)
const grid = 'grid grid-cols-1 gap-4 @min-[700px]/feed:grid-cols-2 @min-[700px]/feed:gap-[18px] @min-[1080px]/feed:grid-cols-3 @min-[1080px]/feed:gap-5'

watch(sentinel, (target, _, onCleanup) => {
  if (!target || typeof IntersectionObserver === 'undefined') return
  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting && props.hasMore && !props.loading) emit('loadMore')
  }, { root: target.closest('.overflow-y-auto'), rootMargin: '0px 0px 160px' })
  observer.observe(target)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

// Keep the leaving card at its old grid coordinates while its neighbors move up.
function pinCard(element: Element) {
  const card = element as HTMLElement
  Object.assign(card.style, {
    left: `${card.offsetLeft}px`,
    top: `${card.offsetTop}px`,
    width: `${card.offsetWidth}px`,
    position: 'absolute',
  })
}
</script>

<template>
  <section class="@container/feed" aria-label="Projects" :aria-busy="loading">
    <TransitionGroup name="project" tag="div" class="projects relative" :class="grid" @before-leave="pinCard">
      <DiscoverProjectCard
        v-for="(project, index) in projects"
        :key="project.id"
        :project="project"
        :eager="index < 3"
        @hide="emit('hide', project.id)"
      />
    </TransitionGroup>
    <div v-if="loading" role="status">
      <span class="sr-only">Loading projects…</span>
      <div :class="grid" class="mt-4 @min-[700px]/feed:mt-[18px] @min-[1080px]/feed:mt-5" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="grid aspect-[5/4] grid-rows-[58%_23%_19%] overflow-hidden rounded-[18px] border border-catalog-border">
          <USkeleton class="rounded-none" />
          <div class="flex items-center gap-3 px-4">
            <USkeleton class="size-10" />
            <USkeleton class="h-4 w-1/2" />
          </div>
          <div class="mx-4 flex items-center gap-2 border-t border-catalog-border">
            <USkeleton class="size-8 rounded-full" />
            <USkeleton class="h-3 w-1/3" />
          </div>
        </div>
      </div>
    </div>
    <UEmpty v-else-if="error" title="Couldn’t load projects." class="py-12">
      <template #actions>
        <UButton variant="outline" @click="emit('loadMore')">Try again</UButton>
      </template>
    </UEmpty>
    <UEmpty v-else-if="!projects.length && !hasMore" title="No projects found." class="py-12">
      <template #actions>
        <UButton variant="outline" @click="emit('reset')">Reset filters</UButton>
      </template>
    </UEmpty>
    <div v-if="hasMore" ref="sentinel" class="mt-6 flex justify-center">
      <UButton variant="outline" color="neutral" :disabled="loading" @click="emit('loadMore')">Load more</UButton>
    </div>
  </section>
</template>

<style scoped>
.project-leave-active { pointer-events: none; }
.project-leave-to { opacity: 0; }

@media (prefers-reduced-motion: no-preference) {
  .project-leave-active { transition: opacity 180ms ease-out; }
  /* Only close a gap after removal. Appending a page can also shift the scroll origin. */
  .projects:has(> .project-leave-active) > .project-move { transition: transform 180ms ease-out; }
}
</style>
