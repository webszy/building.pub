<script setup lang="ts">
const projectUrl = 'https://hypergrep.dev'

async function copyProjectLink() {
  try {
    await navigator.clipboard.writeText(projectUrl)
  } catch {
    // Denied clipboard access leaves the Copy Link label unchanged.
  }
}
</script>

<template>
  <div class="submit-done relative flex w-full min-w-0 flex-col items-center overflow-hidden py-10">
    <div class="pointer-events-none absolute -top-24 h-96 w-96 rounded-full bg-stitch-primary-container/10 blur-3xl" />
    <div class="pointer-events-none absolute top-1/2 -right-20 h-80 w-80 rounded-full bg-[#e2dfff]/30 blur-3xl" />

    <div class="mb-4 flex w-full max-w-[680px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2">
      <div class="flex flex-wrap items-center gap-1 text-stitch-label-md font-semibold text-stitch-text-muted">
        <span class="flex h-6 w-6 items-center justify-center rounded-full bg-[#eae7eb] text-stitch-label-sm font-medium text-[#584237]">1</span>
        <span>URL Input</span>
        <span class="text-[#e4e1e6]">/</span>
        <span class="flex h-6 w-6 items-center justify-center rounded-full bg-[#eae7eb] text-stitch-label-sm font-medium text-[#584237]">2</span>
        <span>Metadata</span>
        <span class="text-[#e4e1e6]">/</span>
        <span class="flex h-6 w-6 items-center justify-center rounded-full bg-stitch-primary-container text-stitch-label-sm font-semibold text-white">3</span>
        <span class="font-semibold text-stitch-on-surface">Confirmed</span>
      </div>
      <span class="inline-flex items-center gap-1 rounded-full bg-[#ffdbca] px-1 py-1 text-stitch-label-sm font-semibold tracking-wide text-[#341100]">
        <span class="material-symbols-outlined submit-done-icon-14" aria-hidden="true">bolt</span>
        FLOW COMPLETE
      </span>
    </div>

    <div class="relative w-full max-w-[680px] overflow-hidden rounded-xl bg-stitch-surface-card p-6 shadow-xl shadow-black/[0.03] md:p-10">
      <div class="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r from-[#ffdbca] via-stitch-primary-container to-stitch-accent-warm-deep" />

      <div class="mb-6 flex flex-col items-center text-center">
        <div class="relative mb-4">
          <div class="flex h-16 w-16 items-center justify-center rounded-full bg-[#ffdbca]/60 text-stitch-primary-container shadow-md">
            <span class="material-symbols-outlined submit-done-icon-34 submit-done-icon-fill" aria-hidden="true">rocket_launch</span>
          </div>
          <span class="material-symbols-outlined absolute -top-1 -right-1 animate-bounce text-[20px] text-stitch-primary-container" aria-hidden="true">auto_awesome</span>
          <span class="material-symbols-outlined absolute -bottom-1 -left-2 text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">arrow_back_ios_new</span>
        </div>
        <h1 class="mb-1 font-stitch-headline text-[32px] leading-10 font-semibold tracking-tight text-stitch-on-surface">
          Project Submitted!
        </h1>
        <p class="max-w-md text-stitch-body-lg font-medium text-stitch-on-surface">
          Thanks for sharing! Your project has been submitted for review.
        </p>
        <p class="mt-1 text-[14px] leading-[22px] text-stitch-text-muted">
          Approved projects will appear in the public Directory.
        </p>
      </div>

      <div class="mb-6 rounded-xl bg-stitch-surface-container-low p-4">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-3 pb-1">
          <span class="text-stitch-label-sm font-medium tracking-wider text-stitch-text-muted uppercase">Extracted Dossier</span>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-[#ffdbca] px-1 py-0.5 text-stitch-label-sm font-semibold text-[#341100]">
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary-container" />
            Under Review · Est. 24h
          </span>
        </div>
        <div class="flex items-center justify-between gap-4 rounded-lg bg-stitch-surface-card p-4 shadow-sm">
          <div class="flex min-w-0 items-center gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#e4e1e6] shadow-inner">
              <span class="material-symbols-outlined submit-done-icon-28 submit-done-icon-fill text-stitch-primary-container" aria-hidden="true">manage_search</span>
            </div>
            <div class="flex min-w-0 flex-col">
              <div class="flex min-w-0 items-center gap-1">
                <span class="truncate font-stitch-headline text-stitch-headline-sm font-semibold tracking-[-0.005em] text-stitch-on-surface">HyperGrep</span>
                <span class="shrink-0 rounded bg-[#eae7eb] px-1.5 py-0.5 text-stitch-label-sm font-medium text-[#584237]">CLI / Rust</span>
              </div>
              <a
                class="flex min-w-0 items-center gap-0.5 truncate text-stitch-body-sm text-[#9d4300] hover:underline"
                href="https://hypergrep.dev"
                rel="noopener noreferrer"
                target="_blank"
              >
                <span class="truncate">https://hypergrep.dev</span>
                <span class="material-symbols-outlined submit-done-icon-14 shrink-0" aria-hidden="true">north_east</span>
              </a>
            </div>
          </div>
          <div class="hidden shrink-0 flex-col items-end text-right sm:flex">
            <span class="text-stitch-label-sm font-medium text-stitch-text-muted">Queued Timestamp</span>
            <span class="font-mono text-stitch-body-sm text-stitch-on-surface">Just now</span>
          </div>
        </div>
        <div class="mt-2 grid grid-cols-3 gap-2 pt-1 text-center">
          <div class="rounded-md bg-stitch-surface-card/60 px-2 py-1.5">
            <div class="text-stitch-label-sm font-medium text-stitch-text-muted">OG Preview</div>
            <div class="flex items-center justify-center gap-1 text-stitch-label-md font-semibold text-stitch-on-surface">
              <span class="material-symbols-outlined submit-done-icon-14 text-stitch-primary-container" aria-hidden="true">check_circle</span>
              Captured
            </div>
          </div>
          <div class="rounded-md bg-stitch-surface-card/60 px-2 py-1.5">
            <div class="text-stitch-label-sm font-medium text-stitch-text-muted">Tech Stack</div>
            <div class="flex items-center justify-center gap-1 text-stitch-label-md font-semibold text-stitch-on-surface">
              <span class="material-symbols-outlined submit-done-icon-14 text-stitch-primary-container" aria-hidden="true">check_circle</span>
              4 Detected
            </div>
          </div>
          <div class="rounded-md bg-stitch-surface-card/60 px-2 py-1.5">
            <div class="text-stitch-label-sm font-medium text-stitch-text-muted">Curator Feed</div>
            <div class="flex items-center justify-center gap-1 text-stitch-label-md font-semibold text-stitch-on-surface">
              <span class="material-symbols-outlined submit-done-icon-14 text-stitch-primary-container" aria-hidden="true">schedule</span>
              Priority 01
            </div>
          </div>
        </div>
      </div>

      <div class="mb-6 flex items-start gap-4 rounded-xl bg-stitch-surface-container-low/70 p-4">
        <div class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stitch-surface-container text-[#584237]">
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">verified_user</span>
        </div>
        <div class="flex flex-col">
          <span class="mb-0.5 text-stitch-label-md font-semibold text-stitch-on-surface">Submitted without an account?</span>
          <p class="text-stitch-body-sm leading-relaxed text-[#584237]">
            That's totally fine! If this is your project, you can claim maker ownership anytime after publication using your domain DNS or GitHub login.
          </p>
        </div>
      </div>

      <div class="mb-4 flex w-full flex-col items-center gap-2 sm:flex-row">
        <a
          class="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg bg-stitch-primary-container px-6 text-stitch-label-md font-semibold text-white shadow-md shadow-stitch-primary-container/20 transition-all hover:opacity-95 active:scale-[0.99] sm:flex-1"
          href="/products"
        >
          <span>Explore Directory</span>
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
        </a>
        <a
          class="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg bg-stitch-surface-card px-6 text-stitch-label-md font-semibold text-stitch-on-surface shadow-sm transition-colors hover:bg-[#eae7eb] active:scale-[0.99] sm:flex-1"
          href="/"
        >
          <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
          <span>Back to Discover</span>
        </a>
      </div>

      <div class="mb-6 flex justify-center">
        <a class="group inline-flex items-center gap-1 text-stitch-label-md font-semibold text-[#9d4300] transition-colors hover:text-[#783200]" href="#">
          <span class="material-symbols-outlined text-[16px] transition-transform group-hover:rotate-45" aria-hidden="true">add_circle</span>
          <span>Submit another project</span>
        </a>
      </div>

      <div class="flex items-center justify-center gap-1 pt-4 text-center">
        <span class="material-symbols-outlined text-[16px] text-stitch-text-muted" aria-hidden="true">shield</span>
        <p class="text-stitch-label-sm font-medium text-stitch-text-muted">
          Every project is manually reviewed to keep building.pub spam-free and high-craft.
        </p>
      </div>
    </div>

    <div class="mt-4 flex w-full max-w-[680px] flex-col items-center justify-between gap-2 px-2 text-stitch-body-sm text-stitch-text-muted sm:flex-row">
      <div class="flex items-center gap-2">
        <span class="h-2 w-2 rounded-full bg-emerald-500" />
        <span>Review Queue: <strong class="font-medium text-stitch-on-surface">Normal Volume</strong></span>
      </div>
      <div class="flex items-center gap-4 text-stitch-label-sm font-medium">
        <span class="text-stitch-text-muted">Ref: <code class="font-mono text-[#584237]">SUB-7704X</code></span>
        <button
          class="inline-flex items-center gap-0.5 text-[#9d4300] hover:underline"
          type="button"
          @click="copyProjectLink"
        >
          <span class="material-symbols-outlined submit-done-icon-13" aria-hidden="true">content_copy</span>
          <span>Copy Link</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.submit-done :deep(.material-symbols-outlined.submit-done-icon-13) { font-size: 13px; }
.submit-done :deep(.material-symbols-outlined.submit-done-icon-14) { font-size: 14px; }
.submit-done :deep(.material-symbols-outlined.submit-done-icon-28) { font-size: 28px; }
.submit-done :deep(.material-symbols-outlined.submit-done-icon-34) { font-size: 34px; }
.submit-done :deep(.material-symbols-outlined.submit-done-icon-fill) {
  font-variation-settings: "FILL" 1, "wght" 400, "GRAD" 0, "opsz" 24;
}
</style>
