<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { projectCategories, projectKinds, projectStages, PROJECT_NAME_MAX, PROJECT_TAGLINE_MAX, PROJECT_DESCRIPTION_MAX } from '~~/shared/projects'
import { parseHttpUrl, SUBMISSION_URL_MAX, type SubmissionDraft, type SubmissionDraftErrors } from '~~/shared/submissions'
import type { ExtractionStatus } from '~/utils/submit-session'

defineSlots<{ author?(): unknown, preview?(): unknown }>()
const props = defineProps<{
  draft: SubmissionDraft
  errors: SubmissionDraftErrors
  extractionStatus: ExtractionStatus
  extractionError: string
  extractionNotice: string
  submitting: boolean
  submissionError: string
  submitDisabled?: boolean
}>()
const emit = defineEmits<{
  update: [field: keyof SubmissionDraft, value: string]
  back: []
  retry: []
  submit: []
}>()
const logoFailed = ref(false)
const previewFailed = ref(false)
const logoSource = computed(() => parseHttpUrl(props.draft.logoUrl))
const previewSource = computed(() => parseHttpUrl(props.draft.previewImageUrl))
watch(logoSource, () => { logoFailed.value = false })
watch(previewSource, () => { previewFailed.value = false })
const inputUi = { base: 'rounded-lg bg-catalog-card text-catalog-foreground ring-catalog-border' }
</script>

<template>
  <div class="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center py-10">
    <div class="mb-4 flex w-full max-w-[720px] items-center justify-between gap-3">
      <button
        type="button"
        :disabled="submitting"
        class="inline-flex items-center gap-1 text-xs font-semibold text-catalog-muted-foreground transition-colors hover:text-catalog-foreground"
        @click="emit('back')"
      >
        <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
        Back
      </button>
      <div class="inline-flex items-center gap-1 rounded-full bg-catalog-secondary px-2.5 py-1 text-[11px] font-medium text-catalog-muted-foreground">
        <span class="h-1.5 w-1.5 rounded-full bg-catalog-brand" />
        Step 2 of 3: Review Details
      </div>
    </div>

    <div class="w-full max-w-[720px] overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card p-5 md:p-10">
      <div class="mb-10 flex flex-col items-center text-center">
        <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-catalog-accent text-catalog-accent-foreground shadow-sm">
          <UIcon name="i-lucide-rocket" class="size-6" aria-hidden="true" />
        </div>
        <h1 class="mb-1 text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">
          Submit a Project
        </h1>
        <p class="max-w-md text-base text-catalog-muted-foreground">
          Found something worth sharing? Help more people discover it.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-catalog-muted-foreground">
          <span class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-lock-open" class="size-4 text-catalog-primary" aria-hidden="true" />
            No account required
          </span>
          <span class="hidden font-bold text-catalog-border sm:block">·</span>
          <span class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-shield-check" class="size-4 text-catalog-primary" aria-hidden="true" />
            Human reviewed
          </span>
          <span class="hidden font-bold text-catalog-border sm:block">·</span>
          <span class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-heart-handshake" class="size-4 text-catalog-primary" aria-hidden="true" />
            Free to submit
          </span>
        </div>
      </div>

      <div class="mb-6 space-y-3 rounded-xl bg-catalog-muted/70 p-4" aria-live="polite">
        <p v-if="extractionStatus === 'loading'" role="status" class="text-[13px] text-catalog-muted-foreground">
          Fetching website metadata… Your edits will be kept.
        </p>
        <p v-else-if="extractionError" role="alert" class="text-[13px] text-error">{{ extractionError }}</p>
        <p v-else class="text-[13px] text-catalog-muted-foreground">{{ extractionNotice }}</p>
        <UButton color="neutral" variant="outline" :disabled="submitting || extractionStatus === 'loading'" @click="emit('retry')">
          Retry Extraction
        </UButton>
      </div>

      <form class="space-y-6" novalidate @submit.prevent="!submitDisabled && emit('submit')">
        <fieldset :disabled="submitting" :aria-busy="submitting" class="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2">
          <legend class="sr-only">Project details</legend>
          <UFormField label="Website URL" name="projectUrl" required :error="errors.projectUrl" class="md:col-span-2" help="Your entered website address is kept, including when extraction follows a redirect.">
            <UInput :model-value="draft.projectUrl" type="url" :maxlength="SUBMISSION_URL_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'projectUrl', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Project Name" name="name" required :error="errors.name" :hint="`${draft.name.length}/${PROJECT_NAME_MAX}`" class="md:col-span-2">
            <UInput :model-value="draft.name" :maxlength="PROJECT_NAME_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'name', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Tagline" name="tagline" :error="errors.tagline" :hint="`${draft.tagline.length}/${PROJECT_TAGLINE_MAX}`" class="md:col-span-2">
            <UInput :model-value="draft.tagline" :maxlength="PROJECT_TAGLINE_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'tagline', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Description" name="description" :error="errors.description" :hint="`${draft.description.length}/${PROJECT_DESCRIPTION_MAX}`" class="md:col-span-2">
            <UTextarea :model-value="draft.description" :maxlength="PROJECT_DESCRIPTION_MAX" :disabled="submitting" :rows="5" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'description', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Category" name="category" required :error="errors.category">
            <USelect :model-value="draft.category || undefined" :items="[...projectCategories]" placeholder="Choose a category" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'category', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Stage" name="stage" required :error="errors.stage">
            <USelect :model-value="draft.stage || undefined" :items="[...projectStages]" placeholder="Choose a stage" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'stage', String($event ?? ''))" />
          </UFormField>
          <details class="space-y-3 md:col-span-2" :open="!!errors.logoUrl || !!errors.previewImageUrl">
            <summary class="cursor-pointer text-sm font-semibold">Optional images and project kind</summary>
            <UFormField label="Logo URL" name="logoUrl" :error="errors.logoUrl" help="Optional remote image URL.">
              <UInput :model-value="draft.logoUrl" type="url" :maxlength="SUBMISSION_URL_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'logoUrl', String($event ?? ''))" />
            </UFormField>
            <UFormField label="Preview Image URL" name="previewImageUrl" :error="errors.previewImageUrl" help="Optional remote image URL.">
              <UInput :model-value="draft.previewImageUrl" type="url" :maxlength="SUBMISSION_URL_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'previewImageUrl', String($event ?? ''))" />
            </UFormField>
            <UFormField label="Project kind" name="kind">
              <USelect :model-value="draft.kind || undefined" :items="[...projectKinds]" placeholder="Optional" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'kind', String($event ?? ''))" />
            </UFormField>
          </details>
          <slot name="author" />
        </fieldset>

        <section class="mx-auto max-w-md overflow-hidden rounded-xl bg-catalog-muted/70 p-4" aria-label="Project preview">
          <p class="mb-3 text-[11px] tracking-wider text-catalog-muted-foreground uppercase">Project Preview</p>
          <slot name="preview">
            <div class="overflow-hidden rounded-lg bg-catalog-card border border-catalog-border">
              <img v-if="previewSource && !previewFailed" :key="previewSource" :src="previewSource" alt="Project preview image" class="aspect-[5/4] w-full object-cover" referrerpolicy="no-referrer" @error="previewFailed = true">
              <div v-else class="flex aspect-[5/4] items-center justify-center bg-catalog-secondary text-catalog-muted-foreground">
                <UIcon name="i-lucide-image" class="size-9" aria-hidden="true" />
                <span class="sr-only">No preview image available</span>
              </div>
              <div class="flex min-w-0 items-start gap-3 p-4">
                <img v-if="logoSource && !logoFailed" :key="logoSource" :src="logoSource" alt="Project logo" class="h-10 w-10 shrink-0 rounded-lg object-cover" referrerpolicy="no-referrer" @error="logoFailed = true">
                <span v-else class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-catalog-accent text-catalog-primary" aria-label="Logo unavailable">{{ draft.name.trim().charAt(0) || '?' }}</span>
                <div class="min-w-0">
                  <h2 class="break-words text-lg text-catalog-foreground">{{ draft.name || 'Project name' }}</h2>
                  <p class="mt-1 break-words text-[13px] text-catalog-muted-foreground">{{ draft.tagline || 'Your project tagline' }}</p>
                  <p class="mt-2 whitespace-pre-line text-sm wrap-anywhere">{{ draft.description }}</p>
                  <p class="mt-2 text-[11px] text-catalog-muted-foreground">{{ draft.category || 'Choose a category' }} · {{ draft.stage || 'Choose a stage' }}</p>
                </div>
              </div>
            </div>
          </slot>
        </section>

        <p v-if="errors.form" role="alert" class="text-[13px] text-error">{{ errors.form }}</p>
        <p v-if="submissionError" role="alert" class="rounded-lg bg-catalog-destructive/10 p-3 text-[13px] text-catalog-foreground">{{ submissionError }}</p>
        <div class="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <UButton color="neutral" variant="outline" size="lg" :disabled="submitting" @click="emit('back')">Back</UButton>
          <UButton type="submit" size="lg" :loading="submitting" :disabled="submitDisabled || extractionStatus === 'loading'" class="justify-center bg-catalog-primary text-catalog-primary-foreground hover:bg-catalog-primary/90">
            {{ submitting ? 'Submitting…' : 'Submit for Review' }}
          </UButton>
        </div>
        <p class="text-center text-[13px] text-catalog-muted-foreground">Your final details will be saved for human review. Only approved projects appear in the public directory.</p>
      </form>
    </div>
  </div>
</template>
