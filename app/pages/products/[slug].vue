<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { definePageMeta, setResponseStatus, useFetch, useRequestEvent, useRoute } from '#imports'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'
import {
  formatProjectPublishedAt,
  type ProjectCategory,
  type ProjectDetailResponse,
  type ProjectStage,
} from '~~/shared/projects'
import { isProjectSlug } from '~~/shared/submissions'

definePageMeta({
  path: '/product/:slug',
  alias: ['/products/:slug'],
})

const route = useRoute()
const slug = computed(() => typeof route.params.slug === 'string' ? route.params.slug : '')
const endpoint = computed(() => `/api/projects/${encodeURIComponent(slug.value)}`)
const { data, error, status, refresh } = await useFetch<ProjectDetailResponse>(endpoint, {
  retry: 0,
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})

const project = computed(() => status.value === 'success' && data.value?.success && data.value.data.slug === slug.value
  ? data.value.data
  : null)
const notFound = computed(() => error.value?.statusCode === 404
  || (data.value?.success === false && data.value.code === 'NOT_FOUND'))
const contentStatus = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'loading'
  return project.value ? 'ready' : 'error'
})
const descriptionParagraphs = computed(() => project.value?.description?.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean) ?? [])
const websiteLabel = computed(() => {
  if (!project.value) return ''
  try { return new URL(project.value.websiteUrl).hostname }
  catch { return project.value.websiteUrl }
})
const claimedBuilders = computed(() => project.value?.claimStatus === 'claimed'
  ? project.value.builders.filter(builder => typeof builder?.id === 'string' && builder.id.trim().length > 0
    && typeof builder.name === 'string' && builder.name.trim().length > 0 && builder.name.length <= 80
    && typeof builder.slug === 'string' && isProjectSlug(builder.slug))
  : [])
const builderCardStatus = computed(() => {
  if (project.value?.claimStatus !== 'claimed') return 'unclaimed'
  return claimedBuilders.value.length > 0 ? 'claimed' : 'unavailable'
})

if (import.meta.dev) {
  watch([project, claimedBuilders], ([current, validBuilders]) => {
    if (current?.claimStatus === 'claimed' && (validBuilders.length === 0 || validBuilders.length !== current.builders.length)) {
      console.warn('[project-claim] Claimed project has missing or invalid linked builders', {
        projectId: current.id,
        projectSlug: current.slug,
        linkedBuilderCount: current.builders.length,
        validBuilderCount: validBuilders.length,
      })
    }
  }, { immediate: true })
}

usePageMeta(() => seo.pages.product(project.value))

// Keep error states inside the existing layout while returning a useful HTTP status.
if (import.meta.server && contentStatus.value === 'error') {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, notFound.value ? 404 : error.value?.statusCode === 503 ? 503 : 500)
}

const categoryIcons: Record<ProjectCategory, string> = {
  'Developer Tools': 'i-lucide-terminal',
  'AI & Agents': 'i-lucide-bot',
  'Web Apps': 'i-lucide-panels-top-left',
  'Mobile Apps': 'i-lucide-smartphone',
  Design: 'i-lucide-palette',
}
const stageStyles: Record<ProjectStage, { badge: string, text: string, dot: string }> = {
  Building: { badge: 'bg-amber-50 text-amber-800', text: 'text-amber-800', dot: 'bg-amber-500' },
  Launched: { badge: 'bg-emerald-50 text-emerald-800', text: 'text-emerald-700', dot: 'bg-emerald-600' },
  Experiment: { badge: 'bg-purple-50 text-purple-700', text: 'text-purple-700', dot: 'bg-purple-500' },
}

const previewFailed = ref(false)
const sharing = ref(false)
const shareFeedback = ref<'idle' | 'shared' | 'copied' | 'error'>('idle')
const shareMessage = computed(() => ({
  idle: '',
  shared: 'Project shared.',
  copied: 'Project link copied.',
  error: 'Couldn’t share this project. Please try again.',
})[shareFeedback.value])
let shareAttempt = 0
let shareTimer: ReturnType<typeof setTimeout> | undefined

function resetMediaState() {
  shareAttempt++
  clearTimeout(shareTimer)
  previewFailed.value = false
  sharing.value = false
  shareFeedback.value = 'idle'
}
watch([() => project.value?.slug, () => project.value?.previewImageUrl], resetMediaState)
onBeforeUnmount(() => {
  shareAttempt++
  clearTimeout(shareTimer)
})

async function shareProject() {
  const current = project.value
  if (!current || sharing.value) return
  const attempt = ++shareAttempt
  clearTimeout(shareTimer)
  sharing.value = true
  shareFeedback.value = 'idle'
  try {
    const url = new URL(`/product/${current.slug}`, seo.site.url).href
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: `${current.name} on ${seo.site.name}`, text: current.tagline || current.description || undefined, url })
      if (attempt === shareAttempt) shareFeedback.value = 'shared'
    } else {
      await navigator.clipboard.writeText(url)
      if (attempt === shareAttempt) shareFeedback.value = 'copied'
    }
  } catch (error) {
    if (attempt === shareAttempt && (error as { name?: string } | null)?.name !== 'AbortError') shareFeedback.value = 'error'
  } finally {
    if (attempt === shareAttempt) {
      sharing.value = false
      if (shareFeedback.value === 'copied' || shareFeedback.value === 'shared') {
        shareTimer = setTimeout(() => { shareFeedback.value = 'idle' }, 2500)
      }
    }
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-7xl py-8">
    <nav aria-label="Breadcrumb" class="mb-8 flex min-w-0 items-center gap-2 text-stitch-label-md">
      <NuxtLink to="/directory" class="inline-flex shrink-0 items-center gap-1.5 text-stitch-text-muted transition-colors hover:text-stitch-on-surface">
        <UIcon name="i-lucide-folder-open" class="size-4" aria-hidden="true" />
        Directory
      </NuxtLink>
      <span class="text-stitch-text-muted" aria-hidden="true">/</span>
      <span class="truncate font-semibold tracking-tight text-stitch-on-surface" aria-current="page">{{ project?.name || 'Project' }}</span>
    </nav>

    <UiAsyncState
      :status="contentStatus"
      loading-label="Loading project…"
      error-title="Couldn’t load this project"
      error-description="Please try again in a moment."
      retry-label="Try Again"
      @retry="refresh()"
    >
      <template #loading>
        <div class="grid grid-cols-1 items-start gap-8 lg:grid-cols-12" aria-hidden="true">
          <div class="space-y-8 lg:col-span-8">
            <USkeleton class="h-48 w-full rounded-xl" />
            <USkeleton class="aspect-[16/10] w-full rounded-xl" />
          </div>
          <div class="space-y-6 lg:col-span-4">
            <USkeleton class="h-64 w-full rounded-xl" />
            <USkeleton class="h-80 w-full rounded-xl" />
          </div>
        </div>
      </template>
      <template v-if="notFound" #error>
        <UCard class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0" :ui="{ body: 'flex flex-col items-center gap-4 px-6 py-16 text-center sm:px-8' }">
          <UIcon name="i-lucide-folder-search" class="size-10 text-stitch-text-muted" aria-hidden="true" />
          <h1 class="font-stitch-headline text-stitch-headline-md font-semibold">Project not found</h1>
          <p class="text-stitch-text-muted">This project is unavailable or hasn’t been published yet.</p>
          <UButton to="/directory" color="neutral" variant="soft">Explore Projects</UButton>
        </UCard>
      </template>

      <div v-if="project" class="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div class="flex min-w-0 flex-col gap-8 lg:col-span-8">
          <UCard class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0" :ui="{ body: 'flex flex-col gap-6 p-6 sm:p-8' }">
            <div class="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
              <div class="flex min-w-0 items-start gap-4">
                <UAvatar
                  :src="project.logoUrl || undefined"
                  :alt="project.name"
                  :icon="categoryIcons[project.category]"
                  class="size-12 shrink-0 rounded-xl bg-stitch-on-surface text-stitch-primary-container shadow-sm"
                  :ui="{ icon: 'size-6', image: 'rounded-xl object-cover' }"
                />
                <div class="min-w-0">
                  <h1 class="font-stitch-headline text-[26px] leading-[34px] font-bold tracking-tight wrap-anywhere sm:text-[32px] sm:leading-10">{{ project.name }}</h1>
                  <p v-if="project.tagline" class="mt-1.5 text-stitch-body-lg leading-snug wrap-anywhere text-stitch-on-surface/75">{{ project.tagline }}</p>
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-3 sm:self-start">
                <UButton
                  :to="project.websiteUrl"
                  external
                  target="_blank"
                  rel="noopener noreferrer"
                  color="neutral"
                  class="h-10 justify-center gap-2 rounded-lg bg-stitch-primary-container px-5 text-stitch-label-md font-semibold text-white shadow-[0_4px_14px_rgba(249,115,22,0.22)] transition-all hover:bg-stitch-accent-warm-deep active:scale-95"
                >
                  Visit Website
                  <UIcon name="i-lucide-arrow-up-right" class="size-[18px]" aria-hidden="true" />
                </UButton>
                <UButton
                  type="button"
                  color="neutral"
                  variant="soft"
                  square
                  :icon="shareFeedback === 'copied' || shareFeedback === 'shared' ? 'i-lucide-check' : 'i-lucide-share-2'"
                  :loading="sharing"
                  :disabled="sharing"
                  aria-label="Share project"
                  title="Share Project"
                  class="size-10 justify-center rounded-lg bg-stitch-surface-container-low text-stitch-on-surface hover:bg-stitch-surface-container"
                  @click="shareProject"
                />
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2">
              <UBadge color="neutral" variant="soft" class="gap-1.5 rounded-md bg-slate-100 px-3 py-1 text-stitch-label-md text-stitch-on-surface">
                <UIcon :name="categoryIcons[project.category]" class="size-4 text-stitch-tertiary" aria-hidden="true" />
                {{ project.category }}
              </UBadge>
              <UBadge color="neutral" variant="soft" class="gap-1.5 rounded-md px-3 py-1 text-stitch-label-md" :class="stageStyles[project.stage].badge">
                <span class="size-2 rounded-full" :class="stageStyles[project.stage].dot" aria-hidden="true" />
                {{ project.stage }}
              </UBadge>
              <UBadge v-if="project.isOpenSource" color="neutral" variant="soft" class="gap-1.5 rounded-md bg-stitch-surface-container-low px-3 py-1 text-stitch-label-md text-stitch-on-surface/75">
                <UIcon name="i-lucide-code-2" class="size-4 text-stitch-text-muted" aria-hidden="true" />
                Open Source
              </UBadge>
            </div>
            <p v-if="shareMessage" role="status" aria-live="polite" class="text-stitch-body-sm" :class="shareFeedback === 'error' ? 'text-red-700' : 'text-emerald-700'">{{ shareMessage }}</p>
          </UCard>

          <UCard class="overflow-hidden rounded-xl bg-stitch-surface-card shadow-sm ring-0" :ui="{ body: 'p-0 sm:p-0' }">
            <div class="relative aspect-[16/10] w-full overflow-hidden bg-stitch-surface-container">
              <img
                v-if="project.previewImageUrl && !previewFailed"
                :src="project.previewImageUrl"
                :alt="`${project.name} preview`"
                class="h-full w-full object-scale-down object-center"
                @error="previewFailed = true"
              >
              <div v-else class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-stitch-text-muted">
                <UIcon name="i-lucide-image" class="size-10" aria-hidden="true" />
                <span class="text-stitch-body-sm">No preview image available</span>
              </div>
            </div>
          </UCard>

          <UCard class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0" :ui="{ body: 'flex flex-col gap-6 p-6 sm:p-8' }">
            <div class="flex items-center gap-3">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-stitch-primary-container/15 text-stitch-accent-warm-deep">
                <UIcon name="i-lucide-file-text" class="size-5" aria-hidden="true" />
              </span>
              <h2 class="font-stitch-headline text-stitch-headline-md font-semibold tracking-tight">About This Project</h2>
            </div>
            <div class="space-y-5 text-stitch-body-lg leading-relaxed wrap-anywhere text-stitch-on-surface/75">
              <p v-for="(paragraph, index) in descriptionParagraphs" :key="index" class="whitespace-pre-line">{{ paragraph }}</p>
              <p v-if="descriptionParagraphs.length === 0" class="text-stitch-text-muted">A project description hasn’t been added yet.</p>
            </div>
          </UCard>
        </div>

        <div class="flex min-w-0 flex-col gap-6 lg:col-span-4">
          <UCard class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0" :ui="{ body: 'flex flex-col gap-4 p-6' }">
            <template v-if="builderCardStatus === 'claimed'">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-stitch-headline text-stitch-headline-sm font-semibold">Meet the Builder</h2>
                <UBadge color="neutral" variant="soft" class="gap-1 rounded-full bg-stitch-primary-container/20 px-2 py-0.5 text-stitch-label-sm font-medium text-stitch-accent-warm-deep">
                  <UIcon name="i-lucide-circle-check" class="size-3" aria-hidden="true" />
                  Claimed
                </UBadge>
              </div>
              <div class="space-y-6 divide-y divide-stitch-border-subtle/40">
                <div v-for="(builder, index) in claimedBuilders" :key="builder.id" class="min-w-0 space-y-6" :class="index > 0 ? 'pt-6' : undefined">
                  <div class="flex items-center gap-4">
                    <UAvatar :src="builder.avatarUrl || undefined" :alt="builder.name" class="size-14 shrink-0 bg-stitch-surface-container-low text-stitch-text-muted shadow-sm" />
                    <div class="min-w-0">
                      <h3 class="font-stitch-headline text-stitch-headline-sm font-bold wrap-anywhere">
                        <NuxtLink :to="`/builders/${builder.slug}`" class="transition-colors hover:text-stitch-primary-container">{{ builder.name }}</NuxtLink>
                      </h3>
                      <p class="mt-0.5 text-stitch-body-sm wrap-anywhere text-stitch-text-muted">@{{ builder.slug }}</p>
                    </div>
                  </div>
                  <UButton :to="`/builders/${builder.slug}`" :aria-label="`View ${builder.name}’s profile`" color="neutral" variant="soft" class="h-10 w-full justify-center gap-2 rounded-md bg-stitch-surface-container-low text-stitch-label-md font-semibold text-stitch-on-surface hover:bg-stitch-surface-container">
                    View Builder Profile
                    <UIcon name="i-lucide-arrow-right" class="size-[18px]" aria-hidden="true" />
                  </UButton>
                </div>
              </div>
            </template>
            <template v-else-if="builderCardStatus === 'unclaimed'">
              <div class="flex items-center gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-stitch-surface-container-low text-stitch-text-muted">
                  <UIcon name="i-lucide-shield-check" class="size-5" aria-hidden="true" />
                </span>
                <div class="min-w-0">
                  <h2 class="font-stitch-headline text-stitch-headline-sm font-semibold">Unclaimed Project</h2>
                  <p class="mt-0.5 text-stitch-body-sm text-stitch-text-muted">No verified Builder yet</p>
                </div>
              </div>
              <p class="text-sm leading-relaxed text-stitch-on-surface/75">Are you the creator of this project? Claim it to connect your Builder profile.</p>
              <div class="flex flex-col gap-2 pt-2">
                <UButton
                  type="button"
                  disabled
                  color="neutral"
                  aria-describedby="project-claim-coming-soon"
                  class="h-10 w-full justify-center gap-2 rounded-md bg-stitch-primary-container px-4 text-stitch-label-md font-semibold text-white shadow-[0_4px_14px_rgba(249,115,22,0.15)] disabled:cursor-not-allowed disabled:bg-stitch-primary-container disabled:opacity-60"
                >
                  <UIcon name="i-lucide-badge-check" class="size-4" aria-hidden="true" />
                  Claim This Project
                </UButton>
                <p id="project-claim-coming-soon" class="text-center text-stitch-label-sm tracking-wide text-stitch-text-muted">Coming soon</p>
              </div>
            </template>
            <template v-else>
              <h2 class="font-stitch-headline text-stitch-headline-sm font-semibold">Builder information unavailable</h2>
              <p class="text-sm leading-relaxed text-stitch-text-muted">Builder details are temporarily unavailable.</p>
            </template>
          </UCard>

          <UCard class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0" :ui="{ body: 'flex flex-col gap-5 p-6' }">
            <div class="flex items-center justify-between pb-1">
              <h2 class="font-stitch-headline text-stitch-headline-sm font-semibold">Project Details</h2>
              <UIcon name="i-lucide-info" class="size-5 text-stitch-text-muted" aria-hidden="true" />
            </div>
            <dl class="flex flex-col divide-y divide-stitch-border-subtle/40 text-stitch-body-sm">
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">Category</dt>
                <dd class="text-right font-medium">{{ project.category }}</dd>
              </div>
              <div v-if="project.kind" class="flex items-center justify-between gap-4 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">Product Type</dt>
                <dd class="text-right font-medium">{{ project.kind }}</dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">Status</dt>
                <dd class="inline-flex items-center gap-1.5 font-semibold" :class="stageStyles[project.stage].text">
                  <span class="size-1.5 rounded-full" :class="stageStyles[project.stage].dot" aria-hidden="true" />
                  {{ project.stage }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">License</dt>
                <dd class="text-right text-stitch-text-muted">Not specified</dd>
              </div>
              <div class="flex flex-col gap-2 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">Tech Stack</dt>
                <dd class="text-stitch-text-muted">Not listed</dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-stitch-label-md text-stitch-text-muted">Added</dt>
                <dd class="text-right font-medium"><time :datetime="project.publishedAt">{{ formatProjectPublishedAt(project.publishedAt) }}</time></dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="shrink-0 text-stitch-label-md text-stitch-text-muted">Official Website</dt>
                <dd class="min-w-0">
                  <a :href="project.websiteUrl" target="_blank" rel="noopener noreferrer" class="inline-flex max-w-full items-center gap-1 font-medium text-stitch-primary-container transition-colors hover:text-stitch-accent-warm-deep">
                    <span class="truncate">{{ websiteLabel }}</span>
                    <UIcon name="i-lucide-arrow-up-right" class="size-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            </dl>
          </UCard>
        </div>
      </div>
    </UiAsyncState>
  </div>
</template>
