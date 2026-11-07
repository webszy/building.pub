<template>
  <div class="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center py-10">
    <div class="mb-4 flex w-full max-w-[720px] items-center justify-between gap-3">
      <NuxtLink
        to="/directory"
        class="inline-flex items-center gap-1 text-stitch-label-md font-semibold text-stitch-text-muted transition-colors hover:text-stitch-on-surface"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
        Back to Directory
      </NuxtLink>
      <div class="inline-flex items-center gap-1 rounded-full bg-[#eae7eb] px-2.5 py-1 text-stitch-label-sm font-medium text-[#584237]">
        <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-stitch-primary-container" />
        Step 1 of 2: Inspection
      </div>
    </div>

    <div class="relative w-full max-w-[720px] overflow-hidden rounded-xl bg-stitch-surface-card p-6 shadow-sm md:p-10">
      <div class="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-stitch-primary-container/20 via-stitch-primary-container to-[#645efb]/40" />

      <div class="mb-10 flex flex-col items-center text-center">
        <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#ffdbca]/60 text-[#341100] shadow-sm">
          <span class="material-symbols-outlined text-[24px]" aria-hidden="true">rocket_launch</span>
        </div>
        <h1 class="mb-1 font-stitch-headline text-[32px] leading-10 font-semibold tracking-tight text-stitch-on-surface">
          Submit a Project
        </h1>
        <p class="max-w-md text-stitch-body-lg text-stitch-text-muted">
          Found something worth sharing? Help more people discover it.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2 text-stitch-label-md font-semibold text-[#584237]">
          <span class="inline-flex items-center gap-1">
            <span class="material-symbols-outlined text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">lock_open_right</span>
            No account required
          </span>
          <span class="font-bold text-[#dcd9dd]">·</span>
          <span class="inline-flex items-center gap-1">
            <span class="material-symbols-outlined text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">verified_user</span>
            Human reviewed
          </span>
          <span class="font-bold text-[#dcd9dd]">·</span>
          <span class="inline-flex items-center gap-1">
            <span class="material-symbols-outlined text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">volunteer_activism</span>
            Free to submit
          </span>
        </div>
      </div>

      <div class="mb-6 w-full">
        <div class="flex flex-col items-stretch gap-2 md:flex-row">
          <div class="relative min-w-0 flex-1">
            <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-stitch-text-muted">
              <span class="material-symbols-outlined text-[20px] text-stitch-primary-container" aria-hidden="true">link</span>
            </div>
            <input
              aria-label="Target Project URL"
              class="h-11 w-full cursor-not-allowed rounded-lg bg-stitch-surface-container-low pr-24 pl-11 text-[14px] leading-[22px] text-stitch-on-surface opacity-90 shadow-inner select-none"
              disabled
              type="url"
              value="https://hypergrep.dev"
            >
            <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
              <span class="rounded bg-[#e4e1e6] px-2 py-0.5 text-stitch-label-sm font-medium text-[#584237]">LOCK</span>
            </div>
          </div>
          <button
            type="button"
            class="inline-flex h-11 min-w-[140px] cursor-wait items-center justify-center gap-2 rounded-lg bg-stitch-inverse-surface px-6 text-stitch-label-md font-semibold text-stitch-inverse-on-surface shadow-sm"
            disabled
          >
            <svg class="h-4 w-4 animate-spin text-stitch-primary-container" fill="none" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
              <path class="opacity-75" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" fill="currentColor" />
            </svg>
            <span class="tracking-wide">Fetching...</span>
          </button>
        </div>
      </div>

      <div class="relative w-full overflow-hidden rounded-xl bg-stitch-surface-container-low/70 p-6">
        <div class="pointer-events-none absolute -top-8 -right-8 h-44 w-44 rounded-full bg-stitch-primary-container/5 blur-2xl" />
        <div class="pointer-events-none absolute -bottom-6 -left-6 h-36 w-36 rounded-full bg-[#645efb]/5 blur-xl" />

        <div class="relative z-10 flex flex-col gap-4">
          <div class="flex items-center justify-between gap-4 pb-2">
            <div class="flex min-w-0 items-center gap-4">
              <div class="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stitch-surface-card text-stitch-primary-container shadow-sm">
                <span class="absolute h-full w-full animate-ping rounded-xl bg-stitch-primary-container/20" />
                <span class="material-symbols-outlined submit-process-icon-22 relative z-10 animate-spin [animation-duration:4s]" aria-hidden="true">radar</span>
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-stitch-headline text-stitch-headline-sm font-semibold text-stitch-on-surface">
                    Fetching project information...
                  </h2>
                  <span class="inline-flex animate-pulse items-center rounded-full bg-[#ffdbca] px-2 py-0.5 text-stitch-label-sm font-semibold text-[#341100]">
                    Live Crawl
                  </span>
                </div>
                <p class="mt-0.5 text-stitch-body-sm text-stitch-text-muted">
                  Reading DOM tags, JSON-LD schema, and Open Graph protocol data.
                </p>
              </div>
            </div>
            <div class="hidden shrink-0 flex-col items-end sm:flex">
              <span class="text-stitch-label-md font-semibold tracking-wider text-stitch-on-surface">64%</span>
              <span class="text-stitch-label-sm font-medium text-stitch-text-muted">Estimated: 1.2s</span>
            </div>
          </div>

          <div
            class="h-1.5 w-full overflow-hidden rounded-full bg-[#eae7eb]"
            role="progressbar"
            aria-valuenow="64"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="Extraction progress"
          >
            <div class="h-full w-[64%] rounded-full bg-stitch-primary-container" />
          </div>

          <div class="mt-1 flex flex-col gap-1">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stitch-surface-card px-4 py-2.5 shadow-sm">
              <div class="flex min-w-0 items-center gap-4">
                <div class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stitch-accent-warm-deep/10 text-stitch-accent-warm-deep">
                  <span class="material-symbols-outlined text-[16px] font-bold" aria-hidden="true">check</span>
                </div>
                <span class="text-[14px] leading-[22px] text-stitch-on-surface">
                  Connecting to <span class="font-medium">hypergrep.dev</span>...
                </span>
              </div>
              <div class="flex items-center gap-1.5 text-stitch-label-sm font-medium text-stitch-accent-warm-deep">
                <span>DNS 200 OK</span>
                <span class="material-symbols-outlined submit-process-icon-14" aria-hidden="true">done_all</span>
              </div>
            </div>

            <div class="relative flex flex-wrap items-center justify-between gap-2 overflow-hidden rounded-lg bg-stitch-surface-card px-4 py-2.5 shadow-sm">
              <div class="absolute top-0 bottom-0 left-0 w-1 bg-stitch-primary-container" />
              <div class="flex min-w-0 items-center gap-4 pl-1">
                <div class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ffdbca] text-[#341100]">
                  <span class="material-symbols-outlined animate-spin text-[16px]" aria-hidden="true">sync</span>
                </div>
                <div class="flex min-w-0 flex-col">
                  <span class="text-[14px] leading-[22px] font-medium text-stitch-on-surface">
                    Extracting Open Graph image &amp; favicon...
                  </span>
                  <span class="text-stitch-label-sm font-medium text-stitch-text-muted">
                    Found og:image: <span class="break-all text-[#584237]">https://hypergrep.dev/og.png</span>
                  </span>
                </div>
              </div>
              <div class="flex items-center gap-1 text-stitch-label-sm font-medium text-stitch-primary-container">
                <span class="inline-block h-2 w-2 animate-pulse rounded-full bg-stitch-primary-container" />
                In progress
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stitch-surface-card/60 px-4 py-2.5 text-stitch-text-muted">
              <div class="flex min-w-0 items-center gap-4">
                <div class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#eae7eb] text-stitch-text-muted">
                  <span class="material-symbols-outlined text-[16px]" aria-hidden="true">hourglass_empty</span>
                </div>
                <span class="text-[14px] leading-[22px]">
                  Parsing title and project summary...
                </span>
              </div>
              <span class="text-stitch-label-sm font-medium">Queued</span>
            </div>
          </div>

          <div class="mt-1 flex items-center justify-between gap-3 pt-2">
            <div class="flex min-w-0 items-center gap-1 text-stitch-body-sm text-stitch-text-muted">
              <span class="material-symbols-outlined shrink-0 text-[16px]" aria-hidden="true">info</span>
              <span>Crawling takes 2-4 seconds on average</span>
            </div>
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 rounded-lg px-4 py-1.5 text-stitch-label-md font-semibold text-[#584237] transition-colors hover:bg-[#eae7eb] hover:text-stitch-on-surface"
            >
              <span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
              Cancel
            </button>
          </div>
        </div>
      </div>

      <p class="mt-6 text-center text-stitch-body-sm text-stitch-text-muted">
        Need to add details manually instead?
        <button type="button" class="inline-flex items-center gap-0.5 text-stitch-label-md font-semibold text-stitch-primary-container hover:underline">
          Skip automated extraction
          <span class="material-symbols-outlined submit-process-icon-14" aria-hidden="true">arrow_forward</span>
        </button>
      </p>
    </div>

    <div class="mt-6 grid w-full max-w-[720px] grid-cols-1 gap-4 md:grid-cols-2">
      <div class="flex items-start gap-2 rounded-xl bg-stitch-surface-card p-4 shadow-sm">
        <div class="shrink-0 rounded-lg bg-stitch-surface-container p-2 text-[#584237]">
          <span class="material-symbols-outlined text-[20px]" aria-hidden="true">psychology</span>
        </div>
        <div class="min-w-0">
          <h4 class="text-stitch-label-md font-semibold text-stitch-on-surface">Auto-tagging Enabled</h4>
          <p class="mt-0.5 text-stitch-body-sm text-stitch-text-muted">
            Our pipeline suggests primary stacks (Next.js, Rust, Tailwind) directly from the site headers.
          </p>
        </div>
      </div>
      <div class="flex items-start gap-2 rounded-xl bg-stitch-surface-card p-4 shadow-sm">
        <div class="shrink-0 rounded-lg bg-stitch-surface-container p-2 text-[#584237]">
          <span class="material-symbols-outlined text-[20px]" aria-hidden="true">format_image_left</span>
        </div>
        <div class="min-w-0">
          <h4 class="text-stitch-label-md font-semibold text-stitch-on-surface">No Spam Guarantee</h4>
          <p class="mt-0.5 text-stitch-body-sm text-stitch-text-muted">
            Every submission is quality checked by an editor before publication to the global feed.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.material-symbols-outlined.submit-process-icon-14 {
  font-size: 14px;
}

.material-symbols-outlined.submit-process-icon-22 {
  font-size: 22px;
}
</style>
