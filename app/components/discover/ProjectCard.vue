<script setup lang="ts">
import { NuxtLink } from '#components'
import type { DiscoverProject } from '~~/shared/discover'
import { isProjectSlug } from '~~/shared/submissions'

const props = defineProps<{ project: DiscoverProject, eager?: boolean, preview?: boolean }>()
defineEmits<{ hide: [] }>()

const card = ref<HTMLElement | null>(null)
if (!props.preview) useDiscoverImpressions(card, props.project.id)
const cover = ref<HTMLImageElement | null>(null)
const missingCover = ref(false)
const mounted = ref(false)
const dots = { Launched: 'bg-success', Building: 'bg-catalog-brand', Experiment: 'bg-catalog-muted-foreground' }
const builder = computed(() => {
  const { builder } = props.project
  if (!builder?.id.trim() || !builder.name.trim()
    || builder.name.length > 80 || !isProjectSlug(builder.slug)) return null
  return builder
})
const builderLabel = computed(() => builder.value?.name ?? 'No verified builder')

onMounted(() => {
  mounted.value = true
  // A broken eager image may have fired its error before hydration.
  if (cover.value?.complete && !cover.value.naturalWidth) missingCover.value = true
})
</script>

<template>
  <article
    ref="card"
    class="bp-surface project-card @container/card grid aspect-[5/4] w-full min-w-0 overflow-hidden rounded-[18px] border border-catalog-border bg-catalog-card text-catalog-card-foreground shadow-xs transition-[border-color,box-shadow] hover:border-catalog-foreground/20 hover:shadow-sm"
  >
    <component
      :is="project.detailPath ? NuxtLink : 'span'"
      :to="project.detailPath"
      :data-discover-card="preview ? undefined : project.id"
      :prefetch="project.detailPath ? false : undefined"
      class="project-link grid min-h-0 min-w-0 text-left focus-visible:-outline-offset-2!"
    >
      <span class="relative grid min-h-0 place-items-center overflow-hidden bg-catalog-secondary">
        <img
          v-if="project.coverUrl && !missingCover"
          ref="cover"
          :src="project.coverUrl"
          alt=""
          class="absolute inset-0 size-full object-cover"
          :loading="eager ? 'eager' : 'lazy'"
          decoding="async"
          @error="missingCover = true"
        >
        <UIcon v-else name="i-lucide-image" class="size-12 text-catalog-muted-foreground" aria-hidden="true" />
        <span class="bp-tag absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-catalog-accent px-2.5 py-1 text-xs leading-4 font-semibold text-catalog-accent-foreground shadow-sm">
          <span class="size-2.5 rounded-full" :class="dots[project.stage]" />
          {{ project.stage }}
        </span>
        <span v-if="!preview" class="bp-tag absolute top-3 right-3 rounded-full bg-catalog-accent px-2.5 py-1 text-xs font-medium text-catalog-accent-foreground shadow-sm">
          {{ project.claimStatus === 'claimed' ? 'Project claimed' : 'Project unclaimed' }}
        </span>
      </span>
      <span class="info flex min-w-0 items-center gap-2.5 @min-[385px]/card:gap-3">
        <UAvatar
          :src="mounted ? project.logoUrl || undefined : undefined"
          :alt="project.name"
          icon="i-lucide-shapes"
          class="logo rounded-[11px] bg-catalog-accent text-catalog-primary"
          :ui="{ icon: 'size-5' }"
          aria-hidden="true"
        />
        <span class="min-w-0">
          <span class="name block truncate font-bold tracking-tight">{{ project.name }}</span>
          <span class="tagline mt-0.5 block truncate text-catalog-muted-foreground">{{ project.tagline }}</span>
        </span>
      </span>
    </component>
    <div class="feedback flex min-w-0 items-center gap-2 border-t border-catalog-border">
      <component
        :is="builder?.profilePath ? NuxtLink : 'span'"
        :to="builder?.profilePath"
        :prefetch="builder?.profilePath ? false : undefined"
        class="flex min-w-0 items-center gap-2 text-left font-semibold tracking-tight"
        :class="{ 'hover:text-catalog-primary': builder }"
        :title="builderLabel"
      >
        <HomeBuilderAvatar
          v-if="builder"
          :builder="{ name: builder.name, avatar: { src: builder.avatarUrl ?? undefined, imageClass: builder.imageClass } }"
          class="size-[clamp(28px,9.5cqi,40px)]"
        />
        <UAvatar v-else icon="i-lucide-user-round" class="size-[clamp(28px,9.5cqi,40px)] bg-catalog-secondary text-catalog-muted-foreground" aria-hidden="true" />
        <span class="truncate">{{ preview ? 'Credit subject to review' : builderLabel }}</span>
      </component>
      <div v-if="!preview" class="actions ml-auto flex shrink-0 items-center whitespace-nowrap">
        <button type="button" title="Not interested" aria-label="Not interested" class="hover:text-catalog-foreground" @click.stop="$emit('hide')">
          <UIcon name="i-lucide-eye-off" class="size-4 shrink-0" aria-hidden="true" />
          <span>Not interested</span>
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.project-card {
  grid-template-rows: minmax(0, 81fr) minmax(0, 19fr);
  min-height: 230px;
}

.project-link {
  grid-template-rows: minmax(0, 58fr) minmax(0, 23fr);
}

.info, .feedback { margin-inline: clamp(10px, 4cqi, 20px); }
.logo { width: clamp(32px, 10.5cqi, 44px); height: auto; aspect-ratio: 1; }
.name { font-size: clamp(16px, 5cqi, 20px); line-height: 1.2; }
.tagline, .feedback { font-size: clamp(12px, 3.7cqi, 15px); line-height: 1.35; }

.actions {
  gap: clamp(8px, 4cqi, 22px);
  font-size: clamp(12px, 3.35cqi, 14px);
  color: color-mix(in oklab, var(--foreground) 85%, transparent);
}

.actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35em;
  min-height: 36px;
  border-radius: var(--radius);
}

@container card (width < 380px) {
  .info, .feedback { margin-inline: 12px; }
  .actions { gap: 10px; }
}

@container card (width < 335px) {
  .actions { gap: 0; }
  .actions button { width: 36px; }
  .actions button span { display: none; }
}
</style>
