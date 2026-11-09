<script setup lang="ts">
import type { ConfirmedSubmission } from '~~/shared/submissions'

defineProps<{
  submission: ConfirmedSubmission
}>()
const emit = defineEmits<{
  another: []
}>()
</script>

<template>
  <div class="relative flex w-full min-w-0 flex-col items-center overflow-hidden py-10">
    <div class="pointer-events-none absolute -top-24 h-96 w-96 rounded-full bg-stitch-primary-container/10 blur-3xl" />
    <div class="pointer-events-none absolute top-1/2 -right-20 h-80 w-80 rounded-full bg-[#e2dfff]/30 blur-3xl" />

    <div class="mb-4 flex w-full max-w-[680px] flex-wrap items-center justify-between gap-3 px-2 text-stitch-label-md font-semibold text-stitch-text-muted">
      <span>URL Input / Review Details / <span class="text-stitch-on-surface">Confirmed</span></span>
      <span class="rounded-full bg-[#ffdbca] px-3 py-1 text-stitch-label-sm text-[#341100]">Step 3 of 3</span>
    </div>

    <div class="relative w-full max-w-[680px] overflow-hidden rounded-xl bg-stitch-surface-card p-6 shadow-xl shadow-black/[0.03] md:p-10">
      <div class="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r from-[#ffdbca] via-stitch-primary-container to-stitch-accent-warm-deep" />
      <div class="mb-6 flex flex-col items-center text-center" role="status">
        <div class="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#ffdbca]/60 text-stitch-primary-container shadow-md">
          <span class="material-symbols-outlined text-[34px]" aria-hidden="true">rocket_launch</span>
        </div>
        <h1 class="mb-2 font-stitch-headline text-[32px] leading-10 font-semibold tracking-tight text-stitch-on-surface">Project Submitted Successfully!</h1>
        <p class="max-w-md text-stitch-body-lg text-stitch-text-muted">
          Your project has been submitted for review. Once approved, it will appear in the public directory.
        </p>
      </div>

      <div class="mb-6 rounded-xl bg-stitch-surface-container-low p-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <span class="text-stitch-label-sm tracking-wider text-stitch-text-muted uppercase">Submission</span>
          <span class="rounded-full bg-[#ffdbca] px-3 py-1 text-stitch-label-sm font-semibold text-[#341100]">Pending Review</span>
        </div>
        <div class="min-w-0 rounded-lg bg-stitch-surface-card p-4 shadow-sm">
          <h2 class="break-words font-stitch-headline text-stitch-headline-sm font-semibold text-stitch-on-surface">{{ submission.name }}</h2>
          <a :href="submission.projectUrl" target="_blank" rel="noopener noreferrer" class="mt-1 block break-all text-stitch-body-sm text-[#9d4300] hover:underline">{{ submission.projectUrl }}</a>
          <dl class="mt-4 space-y-3 text-stitch-body-sm">
            <div>
              <dt class="text-stitch-text-muted">Submission ID</dt>
              <dd class="mt-1 break-all font-mono text-stitch-on-surface">{{ submission.id }}</dd>
            </div>
            <div>
              <dt class="text-stitch-text-muted">Submitted at</dt>
              <dd class="mt-1 break-all text-stitch-on-surface"><time :datetime="submission.submittedAt">{{ submission.submittedAt }}</time></dd>
            </div>
          </dl>
        </div>
      </div>

      <div class="flex flex-col gap-3 sm:flex-row">
        <UButton to="/directory" size="lg" class="flex-1 justify-center bg-stitch-primary-container text-white hover:bg-stitch-primary-container/90">Explore Projects</UButton>
        <UButton color="neutral" variant="outline" size="lg" class="flex-1 justify-center" @click="emit('another')">Submit Another Project</UButton>
      </div>
      <p class="mt-6 text-center text-stitch-body-sm text-stitch-text-muted">Every project is manually reviewed before publication.</p>
    </div>
  </div>
</template>
