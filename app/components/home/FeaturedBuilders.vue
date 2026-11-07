<script setup lang="ts">
import { discoverBuilders, toneClass } from '~/data/discover'

const scroller = ref<HTMLElement | null>(null)

const links = [
  { label: 'Website', icon: 'language', href: 'https://example.com' },
  { label: 'GitHub', icon: 'code', href: 'https://github.com' },
  { label: 'X', icon: 'tag', href: 'https://x.com' },
]

function scrollBuilders(direction: -1 | 1) {
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  scroller.value?.scrollBy({ left: direction * 240, behavior })
}
</script>

<template>
  <section class="flex w-full min-w-0 flex-col gap-2">
    <div class="flex items-end justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-stitch-headline text-stitch-headline-md font-bold tracking-tight text-stitch-on-surface">Meet the Builders</h2>
          <span class="shrink-0 rounded-md border border-stitch-border-subtle bg-stitch-surface-container-low px-2 py-0.5 text-[10px] font-semibold tracking-wider text-stitch-accent-warm-deep uppercase">mock</span>
        </div>
        <p class="text-stitch-body-sm text-stitch-text-muted">Discover the people behind the projects.</p>
      </div>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg border border-stitch-border-subtle bg-stitch-surface-card text-stitch-text-muted shadow-sm transition-colors hover:bg-stitch-surface-container hover:text-stitch-on-surface"
          aria-label="Previous builders"
          @click="scrollBuilders(-1)"
        >
          <span class="material-symbols-outlined text-base" aria-hidden="true">chevron_left</span>
        </button>
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg border border-stitch-border-subtle bg-stitch-surface-card text-stitch-text-muted shadow-sm transition-colors hover:bg-stitch-surface-container hover:text-stitch-on-surface"
          aria-label="Next builders"
          @click="scrollBuilders(1)"
        >
          <span class="material-symbols-outlined text-base" aria-hidden="true">chevron_right</span>
        </button>
      </div>
    </div>
    <div ref="scroller" class="stitch-scroll flex w-full min-w-0 items-center gap-3 overflow-x-auto scroll-smooth pt-1 pb-2">
      <article
        v-for="builder in discoverBuilders"
        :key="builder.name"
        class="flex h-[168px] w-[168px] shrink-0 flex-col justify-between rounded-xl border border-stitch-border-subtle bg-stitch-surface-card p-3 shadow-sm transition-all hover:border-stitch-primary-container/40 hover:shadow-md"
      >
        <div class="flex min-w-0 items-center gap-2">
          <img :src="builder.avatar" :alt="builder.name" class="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-stitch-border-subtle">
          <span class="truncate font-stitch-headline text-sm font-semibold text-stitch-on-surface">{{ builder.name }}</span>
        </div>
        <div>
          <span class="inline-block max-w-full truncate rounded bg-stitch-surface-container-low px-2 py-0.5 text-[11px] font-medium" :class="toneClass(builder.tone)">{{ builder.role }}</span>
        </div>
        <div class="flex items-center gap-2.5 border-t border-stitch-border-subtle/60 pt-1 text-stitch-text-muted">
          <a
            v-for="link in links"
            :key="link.label"
            :href="link.href"
            class="transition-colors hover:text-stitch-primary-container"
            :aria-label="link.label"
            :title="link.label"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="material-symbols-outlined text-[17px]" aria-hidden="true">{{ link.icon }}</span>
          </a>
        </div>
      </article>
    </div>
  </section>
</template>
