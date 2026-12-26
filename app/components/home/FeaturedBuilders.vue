<script setup lang="ts">
import { findBuilderProfile, type BuilderProfileLink } from '~/data/builder-profiles'

const builder = findBuilderProfile('elena-rostova')

const linkIcons: Record<BuilderProfileLink['kind'], string> = {
  website: 'language',
  github: 'code',
  x: 'alternate_email',
}
</script>

<template>
  <section class="flex w-full min-w-0 flex-col gap-2">
    <div class="flex items-end justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-stitch-headline text-stitch-headline-md font-bold tracking-tight text-stitch-on-surface">Meet the Builder</h2>
          <span class="shrink-0 rounded-md border border-stitch-border-subtle bg-stitch-surface-container-low px-2 py-0.5 text-[10px] font-semibold tracking-wider text-stitch-accent-warm-deep uppercase">mock</span>
        </div>
        <p class="text-stitch-body-sm text-stitch-text-muted">Discover the people behind the projects.</p>
      </div>
    </div>
    <div class="flex w-full min-w-0 items-center gap-3 pt-1 pb-2">
      <article
        v-if="builder"
        class="relative flex h-[168px] w-[168px] shrink-0 cursor-pointer flex-col justify-between rounded-xl border border-stitch-border-subtle bg-stitch-surface-card p-3 shadow-sm transition-all hover:border-stitch-primary-container/40 hover:shadow-md"
      >
        <NuxtLink
          :to="`/builder/${builder.slug}`"
          :aria-label="`View ${builder.name} profile`"
          class="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        />
        <div class="flex min-w-0 items-center gap-2">
          <img :src="builder.avatarUrl" :alt="builder.avatarAlt" class="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-stitch-border-subtle">
          <span class="truncate font-stitch-headline text-sm font-semibold text-stitch-on-surface">{{ builder.name }}</span>
        </div>
        <div>
          <span class="inline-block max-w-full truncate rounded bg-stitch-surface-container-low px-2 py-0.5 text-[11px] font-medium text-stitch-accent-warm-deep" :title="builder.role">{{ builder.role }}</span>
        </div>
        <div class="flex items-center gap-2.5 border-t border-stitch-border-subtle/60 pt-1 text-stitch-text-muted">
          <a
            v-for="link in builder.links"
            :key="link.kind"
            :href="link.href"
            class="relative z-20 transition-colors hover:text-stitch-primary-container"
            :aria-label="link.label"
            :title="link.title"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="material-symbols-outlined text-[17px]" aria-hidden="true">{{ linkIcons[link.kind] }}</span>
          </a>
        </div>
      </article>
    </div>
  </section>
</template>
