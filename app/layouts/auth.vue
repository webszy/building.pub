<script setup lang="ts">
useHead({
  link: [
    { key: 'stitch-font-preconnect', rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { key: 'stitch-font-gstatic', rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: 'anonymous' },
    { key: 'stitch-font-families', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap' },
    { key: 'stitch-font-icons', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap' },
  ],
})
</script>

<template>
  <div class="flex min-h-dvh flex-col overflow-x-hidden bg-stitch-surface-canvas font-stitch-body text-stitch-on-surface antialiased">
    <header class="flex items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <NuxtLink class="flex min-w-0 items-center gap-2" to="/">
        <span class="truncate font-stitch-headline text-stitch-headline-sm font-semibold tracking-tight">building.pub</span>
        <span class="shrink-0 rounded border border-stitch-border-subtle bg-stitch-surface-container-low px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-stitch-accent-warm-deep uppercase">Beta</span>
      </NuxtLink>
      <NuxtLink class="shrink-0 text-stitch-body-sm font-medium text-stitch-text-muted transition-colors hover:text-stitch-on-surface" to="/">
        Back to building.pub
      </NuxtLink>
    </header>
    <main class="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
      <div class="w-full max-w-[420px]">
        <slot />
      </div>
    </main>
  </div>
</template>
