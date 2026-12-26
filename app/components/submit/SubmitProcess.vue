<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { projectCategories, projectStages, PROJECT_NAME_MAX, PROJECT_TAGLINE_MAX, PROJECT_DESCRIPTION_MAX } from '~~/shared/projects'
import { parseHttpUrl, SUBMISSION_URL_MAX, type SubmissionDraft, type SubmissionDraftErrors } from '~~/shared/submissions'
import type { ExtractionStatus } from '~/utils/submit-session'

const props = defineProps<{
  draft: SubmissionDraft
  errors: SubmissionDraftErrors
  extractionStatus: ExtractionStatus
  extractionError: string
  extractionNotice: string
  submitting: boolean
  submissionError: string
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
const inputUi = { base: 'rounded-lg bg-white text-stitch-on-surface ring-stitch-border-subtle' }
</script>

<template>
  <div class="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center py-10">
    <div class="mb-4 flex w-full max-w-[720px] items-center justify-between gap-3">
      <button
        type="button"
        :disabled="submitting"
        class="inline-flex items-center gap-1 text-stitch-label-md font-semibold text-stitch-text-muted transition-colors hover:text-stitch-on-surface"
        @click="emit('back')"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
        Back
      </button>
      <div class="inline-flex items-center gap-1 rounded-full bg-[#eae7eb] px-2.5 py-1 text-stitch-label-sm font-medium text-[#584237]">
        <span class="h-1.5 w-1.5 rounded-full bg-stitch-primary-container" />
        Step 2 of 3: Review Details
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

      <div class="mb-6 space-y-3 rounded-xl bg-stitch-surface-container-low/70 p-4" aria-live="polite">
        <p v-if="extractionStatus === 'loading'" role="status" class="text-stitch-body-sm text-stitch-text-muted">
          Fetching website metadata… Your edits will be kept.
        </p>
        <p v-else-if="extractionError" role="alert" class="text-stitch-body-sm text-[#410002]">{{ extractionError }}</p>
        <p v-else class="text-stitch-body-sm text-stitch-text-muted">{{ extractionNotice }}</p>
        <UButton color="neutral" variant="outline" :disabled="submitting || extractionStatus === 'loading'" @click="emit('retry')">
          Retry Extraction
        </UButton>
      </div>

      <form class="space-y-6" novalidate @submit.prevent="emit('submit')">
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
          <UFormField label="Logo URL" name="logoUrl" :error="errors.logoUrl" help="Optional remote image URL.">
            <UInput :model-value="draft.logoUrl" type="url" :maxlength="SUBMISSION_URL_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'logoUrl', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Preview Image URL" name="previewImageUrl" :error="errors.previewImageUrl" help="Optional remote image URL.">
            <UInput :model-value="draft.previewImageUrl" type="url" :maxlength="SUBMISSION_URL_MAX" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'previewImageUrl', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Category" name="category" required :error="errors.category">
            <USelect :model-value="draft.category || undefined" :items="[...projectCategories]" placeholder="Choose a category" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'category', String($event ?? ''))" />
          </UFormField>
          <UFormField label="Stage" name="stage" required :error="errors.stage">
            <USelect :model-value="draft.stage || undefined" :items="[...projectStages]" placeholder="Choose a stage" :disabled="submitting" size="lg" class="w-full" :ui="inputUi" @update:model-value="emit('update', 'stage', String($event ?? ''))" />
          </UFormField>
        </fieldset>

        <section class="overflow-hidden rounded-xl bg-stitch-surface-container-low/70 p-4" aria-label="Project preview">
          <p class="mb-3 text-stitch-label-sm tracking-wider text-stitch-text-muted uppercase">Project Preview</p>
          <div class="overflow-hidden rounded-lg bg-stitch-surface-card shadow-sm">
            <img v-if="previewSource && !previewFailed" :key="previewSource" :src="previewSource" alt="Project preview image" class="aspect-video w-full object-cover" referrerpolicy="no-referrer" @error="previewFailed = true">
            <div v-else class="flex aspect-video items-center justify-center bg-stitch-surface-container text-stitch-text-muted">
              <span class="material-symbols-outlined text-[36px]" aria-hidden="true">image</span>
              <span class="sr-only">No preview image available</span>
            </div>
            <div class="flex min-w-0 items-start gap-3 p-4">
              <img v-if="logoSource && !logoFailed" :key="logoSource" :src="logoSource" alt="Project logo" class="h-10 w-10 shrink-0 rounded-lg object-cover" referrerpolicy="no-referrer" @error="logoFailed = true">
              <span v-else class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#ffdbca] text-stitch-primary-container" aria-label="Logo unavailable">{{ draft.name.trim().charAt(0) || '?' }}</span>
              <div class="min-w-0">
                <h2 class="break-words font-stitch-headline text-stitch-headline-sm text-stitch-on-surface">{{ draft.name || 'Project name' }}</h2>
                <p class="mt-1 break-words text-stitch-body-sm text-stitch-text-muted">{{ draft.tagline || 'Your project tagline' }}</p>
                <p class="mt-2 text-stitch-label-sm text-stitch-text-muted">{{ draft.category || 'Choose a category' }} · {{ draft.stage || 'Choose a stage' }}</p>
              </div>
            </div>
          </div>
        </section>

        <p v-if="errors.form" role="alert" class="text-stitch-body-sm text-[#410002]">{{ errors.form }}</p>
        <p v-if="submissionError" role="alert" class="rounded-lg bg-[#ffdad6] p-3 text-stitch-body-sm text-[#410002]">{{ submissionError }}</p>
        <div class="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <UButton color="neutral" variant="outline" size="lg" :disabled="submitting" @click="emit('back')">Back</UButton>
          <UButton type="submit" size="lg" :loading="submitting" :disabled="extractionStatus === 'loading'" class="justify-center bg-stitch-primary-container text-white hover:bg-stitch-primary-container/90">
            {{ submitting ? 'Submitting…' : 'Submit for Review' }}
          </UButton>
        </div>
        <p class="text-center text-stitch-body-sm text-stitch-text-muted">Your final details will be saved for human review. Only approved projects appear in the public directory.</p>
      </form>
    </div>
  </div>
</template>
