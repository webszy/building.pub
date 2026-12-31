<script setup lang="ts">
import type { ExtractionStatus } from '~/utils/submit-session'

defineProps<{
  projectUrl: string
  extractionStatus: ExtractionStatus
  error: string
}>()
const emit = defineEmits<{
  updateUrl: [value: string]
  extract: []
  manual: []
}>()

const sources = [
  { label: 'Website', icon: 'i-lucide-globe', soon: false },
  { label: 'GitHub', icon: 'i-lucide-github', soon: false },
  { label: 'App Store', icon: 'i-lucide-smartphone', soon: false },
  { label: 'Google Play', icon: 'i-lucide-play', soon: false },
]
</script>

<template>
  <div class="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center py-10">
    <div class="mb-4 flex items-center gap-2">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-catalog-accent px-3 py-1 text-[11px] tracking-wide text-catalog-accent-foreground uppercase">
        <span class="h-1.5 w-1.5 rounded-full bg-catalog-brand" />
        Step 1 of 3
      </span>
      <span class="text-[11px] font-medium text-catalog-muted-foreground">Link Extraction</span>
    </div>

    <div class="w-full max-w-[720px] overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card p-5 md:p-10">
      <div class="flex flex-col">
        <div class="mb-10 text-center">
          <div class="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-catalog-muted text-catalog-primary shadow-sm">
            <UIcon name="i-lucide-link" class="size-[26px]" aria-hidden="true" />
          </div>
          <h1 class="mb-2 text-[32px] leading-10 font-semibold tracking-tight text-catalog-foreground">
            Submit a Project
          </h1>
          <p class="mx-auto max-w-md text-base text-catalog-muted-foreground">
            Found something worth sharing? Help more people discover it.
          </p>
          <div class="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-catalog-muted-foreground">
            <div class="flex items-center gap-1.5">
              <UIcon name="i-lucide-shield-check" class="size-4 text-catalog-primary" aria-hidden="true" />
              <span>No account required</span>
            </div>
            <span class="hidden size-1 rounded-full bg-catalog-border sm:block" />
            <div class="flex items-center gap-1.5">
              <UIcon name="i-lucide-message-square-text" class="size-4 text-catalog-primary" aria-hidden="true" />
              <span>Human reviewed</span>
            </div>
            <span class="hidden size-1 rounded-full bg-catalog-border sm:block" />
            <div class="flex items-center gap-1.5">
              <UIcon name="i-lucide-lock-open" class="size-4 text-catalog-primary" aria-hidden="true" />
              <span>Free to submit</span>
            </div>
          </div>
        </div>

        <form class="mb-6 flex flex-col gap-2" @submit.prevent="emit('extract')">
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <label class="text-xs text-catalog-foreground" for="project-url">Project URL</label>
            <span class="text-[11px] text-catalog-muted-foreground">Direct product or repository link</span>
          </div>
          <div class="flex flex-wrap items-center gap-y-1 rounded-xl border border-catalog-input bg-catalog-card p-1.5 transition-colors hover:border-catalog-muted-foreground/50 focus-within:border-catalog-ring">
            <div class="pointer-events-none flex items-center pr-2 pl-3.5 text-catalog-muted-foreground">
              <UIcon name="i-lucide-globe" class="size-5" aria-hidden="true" />
            </div>
            <input
              id="project-url"
              :value="projectUrl"
              type="url"
              required
              maxlength="2000"
              autocomplete="off"
              placeholder="https://yourproject.com"
              class="h-11 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm leading-[22px] text-catalog-foreground outline-none placeholder:text-catalog-muted-foreground focus:ring-0 disabled:opacity-70"
              @input="emit('updateUrl', ($event.target as HTMLInputElement).value)"
            >
            <button
              type="submit"
              :disabled="extractionStatus === 'loading'"
              class="bp-primary-action inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-catalog-primary px-5 text-xs font-semibold whitespace-nowrap text-catalog-primary-foreground transition-colors hover:bg-catalog-primary/90 disabled:cursor-wait disabled:opacity-70 sm:ml-1 sm:w-auto"
            >
              <template v-if="extractionStatus === 'loading'">
                <span class="h-4 w-4 animate-spin rounded-full border-2 border-catalog-primary-foreground border-t-transparent" />
                <span>Extracting...</span>
              </template>
              <template v-else>
                <span>{{ extractionStatus === 'error' ? 'Retry Extraction' : 'Extract Metadata' }}</span>
                <UIcon name="i-lucide-arrow-right" class="size-[18px]" aria-hidden="true" />
              </template>
            </button>
          </div>
          <p v-if="extractionStatus === 'loading'" role="status" class="mt-2 text-[13px] text-catalog-muted-foreground">
            Fetching website metadata. You can edit the URL or continue manually.
          </p>
          <div v-if="error" role="alert" class="mt-2 rounded-lg bg-catalog-destructive/10 px-3 py-2 text-[13px] text-catalog-foreground">
            {{ error }}
          </div>
          <button
            type="button"
            class="mt-2 self-start text-xs font-semibold text-catalog-primary hover:underline"
            @click="emit('manual')"
          >
            Continue Manually
          </button>
          <button disabled type="button" class="text-left text-xs text-catalog-muted-foreground">I don’t have a link yet · Screenshot submissions unavailable</button>
        </form>

        <div class="flex flex-col gap-3 rounded-xl bg-catalog-muted/70 p-4">
          <div class="flex items-center justify-between gap-3">
            <span class="text-[11px] tracking-wider text-catalog-muted-foreground uppercase">Supported Sources</span>
            <span class="text-[11px] text-catalog-muted-foreground">Public http(s) links</span>
          </div>
          <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
            <div
              v-for="source in sources"
              :key="source.label"
              class="flex flex-wrap items-center justify-between gap-1 rounded-lg p-2.5"
              :class="source.soon ? 'cursor-not-allowed bg-catalog-secondary opacity-60' : 'bg-catalog-card border border-catalog-border'"
            >
              <div class="flex min-w-0 items-center gap-1.5">
                <UIcon :name="source.icon" class="size-[18px]" :class="source.soon ? 'text-catalog-muted-foreground' : 'text-catalog-foreground'" aria-hidden="true" />
                <span class="truncate text-xs" :class="source.soon ? 'text-catalog-muted-foreground' : 'text-catalog-foreground'">{{ source.label }}</span>
              </div>
              <span v-if="source.soon" class="shrink-0 rounded bg-catalog-secondary px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-catalog-muted-foreground uppercase">Soon</span>
            </div>
          </div>
          <p class="pt-1 text-[13px] leading-relaxed text-catalog-muted-foreground">
            Paste the public project link. We suggest details from website metadata; you can edit everything before submitting. You can also enter the details manually.
          </p>
        </div>

        <div class="mt-6 flex items-start gap-2 pt-4">
          <UIcon name="i-lucide-badge-check" class="mt-0.5 shrink-0 size-5 text-catalog-primary" aria-hidden="true" />
          <p class="text-[13px] leading-relaxed text-catalog-muted-foreground">
            Every submission is manually reviewed before appearing in the public directory. A successful submission stays pending until an admin approves it.
          </p>
        </div>
      </div>
    </div>

    <div class="mt-6 grid w-full max-w-[720px] grid-cols-1 gap-4 md:grid-cols-2">
      <div class="flex flex-col justify-between rounded-[20px] border border-catalog-border bg-catalog-card p-4">
        <div class="mb-1 flex items-center gap-2 text-lg text-catalog-foreground">
          <UIcon name="i-lucide-message-square-text" class="size-5 text-catalog-primary" aria-hidden="true" />
          What happens next?
        </div>
        <p class="text-[13px] leading-relaxed text-catalog-muted-foreground">
          Review the suggested project details, make your edits, then submit for human review. Nothing is published until an admin approves it.
        </p>
      </div>
      <div class="flex flex-col justify-between rounded-[20px] border border-catalog-border bg-catalog-card p-4">
        <div class="mb-1 flex items-center gap-2 text-lg text-catalog-foreground">
          <UIcon name="i-lucide-contact" class="size-5 text-catalog-primary" aria-hidden="true" />
          Not your project?
        </div>
        <p class="text-[13px] leading-relaxed text-catalog-muted-foreground">
          Found an incredible solo-built product or open-source repo? You can share the link without claiming ownership.
        </p>
      </div>
    </div>
  </div>
</template>
