<script setup lang="ts">
defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()
</script>

<template>
  <header class="fixed top-0 right-0 left-0 z-40 h-[var(--stitch-header-height)] border-b border-stitch-border-subtle bg-stitch-surface-card/95 backdrop-blur-md">
    <p role="note" aria-label="Test environment notice" class="flex h-8 w-full items-center justify-center bg-yellow-100 px-3 text-center text-xs font-medium text-yellow-900">Test environment — data will not be retained.</p>
    <div class="flex h-16 w-full items-center justify-between gap-3 px-6">
      <NuxtLink class="flex min-w-0 items-center gap-2" to="/">
        <span class="truncate font-stitch-headline text-stitch-headline-sm font-semibold tracking-tight text-stitch-on-surface">building.pub</span>
        <span class="hidden shrink-0 rounded border border-stitch-border-subtle bg-stitch-surface-container-low px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-stitch-accent-warm-deep uppercase sm:inline">Beta</span>
      </NuxtLink>
      <div class="flex shrink-0 items-center gap-3 sm:gap-6">
        <nav class="hidden items-center gap-6 md:flex" aria-label="Main">
          <NuxtLink class="text-stitch-body-sm font-medium text-stitch-text-muted transition-colors hover:text-stitch-on-surface" to="/our-vision">Our Vision</NuxtLink>
        </nav>
        <AuthActions />
        <button
          type="button"
          class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stitch-border-subtle text-stitch-on-surface lg:hidden"
          :aria-expanded="open"
          aria-controls="app-sidebar"
          :aria-label="open ? 'Close menu' : 'Open menu'"
          @click="emit('toggle')"
        >
          <span class="material-symbols-outlined text-xl" aria-hidden="true">{{ open ? 'close' : 'menu' }}</span>
        </button>
      </div>
    </div>
  </header>
</template>
