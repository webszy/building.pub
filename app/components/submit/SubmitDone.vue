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
  <div class="flex w-full min-w-0 flex-col items-center py-10">
    <div class="mb-4 flex w-full max-w-[680px] flex-wrap items-center justify-between gap-3 px-2 text-xs font-semibold text-catalog-muted-foreground">
      <span>URL Input / Review Details / <span class="text-catalog-foreground">Confirmed</span></span>
      <span class="rounded-full bg-catalog-accent px-3 py-1 text-[11px] text-catalog-accent-foreground">Step 3 of 3</span>
    </div>

    <div class="w-full max-w-[680px] overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card p-5 md:p-10">
      <div class="mb-6 flex flex-col items-center text-center" role="status">
        <div class="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-catalog-accent text-catalog-primary shadow-xs">
          <UIcon name="i-lucide-rocket" class="size-[34px]" aria-hidden="true" />
        </div>
        <h1 class="mb-2 text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">Project Submitted Successfully!</h1>
        <p class="max-w-md text-base text-catalog-muted-foreground">
          Your project has been submitted for review. Once approved, it will appear in the public directory.
        </p>
      </div>

      <div class="mb-6 rounded-xl bg-catalog-muted p-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <span class="text-[11px] tracking-wider text-catalog-muted-foreground uppercase">Submission</span>
          <span class="rounded-full bg-catalog-accent px-3 py-1 text-[11px] font-semibold text-catalog-accent-foreground">Pending Review</span>
        </div>
        <div class="min-w-0 rounded-lg border border-catalog-border bg-catalog-card p-4">
          <h2 class="break-words text-lg font-semibold text-catalog-foreground">{{ submission.name }}</h2>
          <a :href="submission.projectUrl" target="_blank" rel="noopener noreferrer" class="mt-1 block break-all text-[13px] text-catalog-primary hover:underline">{{ submission.projectUrl }}</a>
          <dl class="mt-4 space-y-3 text-[13px]">
            <div>
              <dt class="text-catalog-muted-foreground">Submission ID</dt>
              <dd class="mt-1 break-all font-mono text-catalog-foreground">{{ submission.id }}</dd>
            </div>
            <div>
              <dt class="text-catalog-muted-foreground">Submitted at</dt>
              <dd class="mt-1 break-all text-catalog-foreground"><time :datetime="submission.submittedAt">{{ submission.submittedAt }}</time></dd>
            </div>
          </dl>
        </div>
      </div>

      <div class="flex flex-col gap-3 sm:flex-row">
        <UButton to="/directory" size="lg" class="flex-1 justify-center bg-catalog-primary text-catalog-primary-foreground hover:bg-catalog-primary/90">Explore Projects</UButton>
        <UButton color="neutral" variant="outline" size="lg" class="flex-1 justify-center" @click="emit('another')">Submit Another Project</UButton>
      </div>
      <p class="mt-6 text-center text-[13px] text-catalog-muted-foreground">Every project is manually reviewed before publication.</p>
    </div>
  </div>
</template>
