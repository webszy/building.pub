<template>
  <section class="w-full pt-4 pb-2">
    <div class="flex max-w-3xl flex-col gap-3">
      <h1 class="font-stitch-headline text-4xl font-extrabold tracking-tight text-stitch-on-surface">
        Every builder deserves to be seen.
      </h1>
      <h2 class="font-stitch-headline text-xl font-semibold text-stitch-accent-warm-deep">
        Not just what you built. What you’re building.
      </h2>
      <p class="text-stitch-body-lg leading-relaxed text-stitch-text-muted">
        Discover independent projects, meet the people behind them, and explore what they’re building.
      </p>
      <div class="flex flex-col items-stretch gap-3 pt-3 sm:flex-row sm:items-center">
        <div class="relative max-w-lg flex-1">
          <span class="material-symbols-outlined pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-lg text-stitch-text-muted" aria-hidden="true">search</span>
          <input
            type="text"
            aria-label="Search projects, builders, and ideas"
            placeholder="Search projects, builders, and ideas..."
            class="w-full rounded-lg border border-stitch-border-subtle bg-stitch-surface-card py-2.5 pr-14 pl-10 text-stitch-body-sm text-stitch-on-surface shadow-sm transition-all placeholder:text-stitch-text-muted focus:border-stitch-primary-container focus:ring-1 focus:ring-stitch-primary-container focus:outline-none"
          >
          <div class="pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-0.5 rounded border border-stitch-border-subtle bg-stitch-surface-container-low px-1.5 py-0.5 text-[11px] font-medium text-stitch-text-muted">
            <span class="text-[10px]">⌘</span>K
          </div>
        </div>
        <NuxtLink
          class="inline-flex shrink-0 items-center justify-center rounded-lg bg-stitch-primary-container px-5 py-2.5 text-stitch-label-md font-semibold text-stitch-on-secondary shadow-[0_4px_14px_rgba(249,115,22,0.25)] transition-all hover:bg-stitch-accent-warm-deep"
          to="/submit"
        >
          <span class="material-symbols-outlined mr-1.5 text-base" aria-hidden="true">add_circle</span>
          Submit Your Project
        </NuxtLink>
      </div>
      <div class="flex items-center gap-2 pt-0.5 text-stitch-label-sm text-stitch-text-muted">
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        <span>No account required · Human reviewed</span>
      </div>
    </div>
  </section>
</template>
