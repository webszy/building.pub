<script setup lang="ts">
type SubmitState = 'idle' | 'submitting' | 'pending' | 'error'

const projectUrl = ref('')
const state = ref<SubmitState>('idle')
const message = ref('')
const detail = ref('')

const sources = [
  { label: 'Website', icon: 'public', soon: false },
  { label: 'GitHub', icon: 'terminal', soon: false },
  { label: 'App Store', icon: 'brand_awareness', soon: false },
  { label: 'Google Play', icon: 'shop', soon: true },
]

const errorCopy: Record<string, { message: string, detail: string }> = {
  INVALID_URL: {
    message: 'Enter a valid project URL.',
    detail: 'Use a public http or https link, up to 2000 characters.',
  },
  INVALID_BODY: {
    message: 'The submission could not be read.',
    detail: 'Enter the project URL and try again.',
  },
  ALREADY_PENDING: {
    message: 'This project is already waiting for review.',
    detail: 'Your project has been submitted for review. Once approved, it will appear in the public directory.',
  },
  ALREADY_PUBLISHED: {
    message: 'This project is already published.',
    detail: 'That link is already in the public directory.',
  },
  URL_TAKEN: {
    message: 'This project URL is already on file.',
    detail: 'A directory record already uses this link.',
  },
  RATE_LIMITED: {
    message: 'Too many submissions right now.',
    detail: 'Wait a little while before submitting another link.',
  },
  PAYLOAD_TOO_LARGE: {
    message: 'That submission is too large.',
    detail: 'Send only the project URL.',
  },
}

function readErrorCode(error: unknown): string {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = (error as { data?: { code?: unknown } }).data
    if (data && typeof data.code === 'string') return data.code
  }
  return 'INTERNAL_ERROR'
}

async function submitProject() {
  if (state.value === 'submitting') return
  const url = projectUrl.value.trim()
  if (!url) return
  state.value = 'submitting'
  message.value = ''
  detail.value = ''
  try {
    await $fetch('/api/submissions', {
      method: 'POST',
      body: { projectUrl: url },
    })
    state.value = 'pending'
    message.value = 'Project submitted successfully!'
    detail.value = 'Your project has been submitted for review. Once approved, it will appear in the public directory.'
  }
  catch (error) {
    const code = readErrorCode(error)
    const copy = errorCopy[code]
    if (code === 'ALREADY_PENDING') {
      state.value = 'pending'
      message.value = copy?.message ?? 'This project is already waiting for review.'
      detail.value = copy?.detail ?? ''
      return
    }
    state.value = 'error'
    message.value = copy?.message ?? 'The submission could not be saved.'
    detail.value = copy?.detail ?? 'Please try again in a moment.'
  }
}

function submitAnother() {
  projectUrl.value = ''
  message.value = ''
  detail.value = ''
  state.value = 'idle'
}

useSeoMeta({
  title: 'Submit a Project',
  description: 'Found something worth sharing? Submit the project URL for human review.',
})
</script>

<template>
  <div class="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center py-10">
    <div class="mb-4 flex items-center gap-2">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-[#ffdbca] px-3 py-1 text-stitch-label-sm tracking-wide text-[#341100] uppercase">
        <span class="h-1.5 w-1.5 rounded-full bg-stitch-primary-container" />
        For review
      </span>
      <span class="text-stitch-label-sm font-medium text-stitch-text-muted">Project URL</span>
    </div>

    <div class="relative w-full max-w-[720px] overflow-hidden rounded-xl bg-stitch-surface-card p-6 shadow-sm md:p-10">
      <div class="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-[#ffdbca]/25 blur-3xl" />
      <div class="pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-[#e2dfff]/20 blur-3xl" />

      <div class="relative z-10 flex flex-col">
        <div class="mb-10 text-center">
          <div class="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-stitch-surface-container-low text-stitch-primary-container shadow-sm">
            <span class="material-symbols-outlined text-[26px]" aria-hidden="true">add_link</span>
          </div>
          <h1 class="mb-2 font-stitch-headline text-[32px] leading-10 font-semibold tracking-tight text-stitch-on-surface">
            Submit a Project
          </h1>
          <p class="mx-auto max-w-md text-stitch-body-lg text-[#584237]">
            Found something worth sharing? Help more people discover it.
          </p>
          <div class="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-stitch-label-md text-stitch-text-muted">
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">verified_user</span>
              <span>No account required</span>
            </div>
            <span class="h-1 w-1 rounded-full bg-[#e4e1e6]" />
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px] text-stitch-primary-container" aria-hidden="true">rate_review</span>
              <span>Human reviewed</span>
            </div>
            <span class="h-1 w-1 rounded-full bg-[#e4e1e6]" />
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px] text-stitch-accent-warm-deep" aria-hidden="true">lock_open</span>
              <span>Free to submit</span>
            </div>
          </div>
        </div>

        <form class="mb-6 flex flex-col gap-2" @submit.prevent="submitProject">
          <div class="flex items-center justify-between gap-3">
            <label class="text-stitch-label-md text-stitch-on-surface" for="project-url">Project URL</label>
            <span class="text-stitch-label-sm text-stitch-text-muted">Direct product or repository link</span>
          </div>
          <div class="flex items-center rounded-xl bg-white p-1.5 shadow-sm transition-all duration-200 hover:shadow-md">
            <div class="pointer-events-none flex items-center pr-2 pl-3.5 text-stitch-text-muted">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true">language</span>
            </div>
            <input
              id="project-url"
              v-model="projectUrl"
              type="url"
              required
              maxlength="2000"
              autocomplete="off"
              placeholder="https://yourproject.com"
              :disabled="state === 'submitting' || state === 'pending'"
              class="h-11 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm leading-[22px] text-stitch-on-surface outline-none placeholder:text-stitch-text-muted/60 focus:ring-0 disabled:opacity-70"
            >
            <button
              type="submit"
              class="ml-1 inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-stitch-primary-container px-5 text-stitch-label-md whitespace-nowrap text-white shadow-sm transition-all duration-150 hover:opacity-95 hover:shadow-[0_4px_14px_rgba(249,115,22,0.28)] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
              :disabled="state === 'submitting' || state === 'pending'"
            >
              <template v-if="state === 'submitting'">
                <span class="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Submitting...</span>
              </template>
              <template v-else>
                <span>Submit project</span>
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
              </template>
            </button>
          </div>
          <div
            v-if="state === 'pending' || state === 'error'"
            class="submit-fade-in mt-1 flex flex-col gap-1 rounded-lg px-3 py-2 text-stitch-body-sm"
            :class="state === 'error' ? 'bg-[#ffdad6] text-[#410002]' : 'bg-[#ffdbca] text-[#341100]'"
            :role="state === 'error' ? 'alert' : 'status'"
          >
            <p class="font-semibold">{{ message }}</p>
            <p>{{ detail }}</p>
          </div>
          <button
            v-if="state === 'pending'"
            type="button"
            class="self-start text-stitch-label-md text-stitch-primary-container"
            @click="submitAnother"
          >
            Submit another link
          </button>
        </form>

        <div class="flex flex-col gap-3 rounded-xl bg-stitch-surface-container-low/70 p-4">
          <div class="flex items-center justify-between gap-3">
            <span class="text-stitch-label-sm tracking-wider text-stitch-text-muted uppercase">Supported Sources</span>
            <span class="text-stitch-label-sm text-[#584237]">Public http(s) links</span>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div
              v-for="source in sources"
              :key="source.label"
              class="flex items-center justify-between rounded-lg p-2.5"
              :class="source.soon ? 'cursor-not-allowed bg-[#eae7eb] opacity-60' : 'bg-stitch-surface-card shadow-sm'"
            >
              <div class="flex min-w-0 items-center gap-2">
                <span class="material-symbols-outlined text-[18px]" :class="source.soon ? 'text-stitch-text-muted' : 'text-stitch-on-surface'" aria-hidden="true">{{ source.icon }}</span>
                <span class="truncate text-stitch-label-md" :class="source.soon ? 'text-stitch-text-muted' : 'text-stitch-on-surface'">{{ source.label }}</span>
              </div>
              <span v-if="source.soon" class="shrink-0 rounded bg-stitch-surface-container px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-stitch-text-muted uppercase">Soon</span>
            </div>
          </div>
          <p class="pt-1 text-stitch-body-sm leading-relaxed text-stitch-text-muted">
            Paste the public project link. Metadata is not fetched automatically. Google Play submissions are coming soon — submit the official website instead.
          </p>
        </div>

        <div class="mt-6 flex items-start gap-2 pt-4">
          <span class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-stitch-primary-container" aria-hidden="true">verified</span>
          <p class="text-stitch-body-sm leading-relaxed text-[#584237]">
            Every submission is manually reviewed before appearing in the public directory. A successful submission stays pending until an admin approves it.
          </p>
        </div>
      </div>
    </div>

    <div class="mt-6 grid w-full max-w-[720px] grid-cols-1 gap-4 md:grid-cols-2">
      <div class="flex flex-col justify-between rounded-xl bg-stitch-surface-card p-4 shadow-sm">
        <div class="mb-1 flex items-center gap-2 font-stitch-headline text-stitch-headline-sm text-stitch-on-surface">
          <span class="material-symbols-outlined text-[20px] text-stitch-primary-container" aria-hidden="true">rate_review</span>
          What happens next?
        </div>
        <p class="text-stitch-body-sm leading-relaxed text-stitch-text-muted">
          An admin reviews the link and fills in the public project details. Nothing is published until that review is approved.
        </p>
      </div>
      <div class="flex flex-col justify-between rounded-xl bg-stitch-surface-card p-4 shadow-sm">
        <div class="mb-1 flex items-center gap-2 font-stitch-headline text-stitch-headline-sm text-stitch-on-surface">
          <span class="material-symbols-outlined text-[20px] text-stitch-primary-container" aria-hidden="true">badge</span>
          Not your project?
        </div>
        <p class="text-stitch-body-sm leading-relaxed text-stitch-text-muted">
          Found an incredible solo-built product or open-source repo? You can share the link without claiming ownership.
        </p>
      </div>
    </div>
  </div>
</template>

<style>
@keyframes submit-fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}

.submit-fade-in {
  animation: submit-fade-in 0.3s ease;
}
</style>
