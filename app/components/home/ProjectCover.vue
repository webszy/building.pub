<script setup lang="ts">
import type { DiscoverProject } from '~~/shared/discover'
import { builderCover } from '~/data/builders'

const props = defineProps<{
  project: Pick<DiscoverProject, 'id' | 'slug' | 'coverUrl'>
  spotlight?: boolean
  eager?: boolean
}>()

const frame = ref<HTMLElement | null>(null)
const image = ref<HTMLImageElement | null>(null)
const failed = ref(false)
const artwork = computed(() => builderCover((props.spotlight ? 'spotlight.' : 'work/') + props.project.slug))
useDiscoverImpressions(frame, props.project.id)

watch(() => props.project.coverUrl, () => { failed.value = false })
onMounted(() => {
  if (image.value?.complete && !image.value.naturalWidth) failed.value = true
})
</script>

<template>
  <span ref="frame" class="relative block size-full overflow-hidden rounded-[inherit] bg-catalog-secondary">
    <img
      ref="image"
      :src="project.coverUrl && !failed ? project.coverUrl : artwork"
      alt=""
      :loading="eager || spotlight ? 'eager' : 'lazy'"
      :fetchpriority="spotlight ? 'high' : 'auto'"
      class="absolute inset-0 size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/work:scale-[1.025]"
      @error="failed = true"
    >
  </span>
</template>
