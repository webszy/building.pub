<script setup lang="ts">
import { activeDetail, visibleProduct } from '~/utils/site-ads'
import { onMounted, computed, onBeforeUnmount, ref, watch } from 'vue'
import { definePageMeta, setResponseStatus, useFetch, useRequestEvent, useRoute } from '#imports'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'
import { projectCategoryIcon, stageStyles } from '~/data/project-presentation'
import {
  formatProjectPublishedAt,
  type ProjectDetailResponse,
} from '~~/shared/projects'
import { isProjectSlug } from '~~/shared/submissions'
import { projectGraph } from '~~/shared/geo'

definePageMeta({
  alias: ['/products/:slug', '/tools/:slug'],
  middleware: async (to) => {
    if (import.meta.client && /^\/(products|tools)\//i.test(to.path)) {
      const slug = encodeURIComponent(String(to.params.slug))
      const target = await $fetch<ProjectDetailResponse>('/api/projects/' + slug, { retry: 0 }).catch(() => null)
      if (!target?.success) return
      return navigateTo({
        path: `/product/${encodeURIComponent(String(to.params.slug))}`,
        query: to.query,
        hash: to.hash,
      }, { redirectCode: 301, replace: true })
    }
  },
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
onMounted(() => {
  watch(project, (item) => {
    visibleProduct.value = item?.slug
    activeDetail.value = item ? { kind: 'project', id: item.id, slug: item.slug } : undefined
  }, { immediate: true })
})
onBeforeUnmount(() => {
  if (activeDetail.value?.kind === 'project' && activeDetail.value.id === project.value?.id) activeDetail.value = undefined
  if (visibleProduct.value === project.value?.slug) visibleProduct.value = undefined
})

const notFound = computed(() => !project.value && (error.value?.statusCode === 404
  || (data.value?.success === false && data.value.code === 'NOT_FOUND')))
const contentStatus = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'loading'
  return project.value ? 'ready' : 'error'
})
const descriptionParagraphs = computed(() => project.value?.description?.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean) ?? [])
const websiteLabel = computed(() => {
  if (!project.value?.websiteUrl) return ''
  try { return new URL(project.value.websiteUrl).hostname }
  catch { return project.value.websiteUrl }
})
const linkedBuilders = computed(() => project.value?.builders.filter(builder => typeof builder?.id === 'string' && builder.id.trim().length > 0
  && typeof builder.name === 'string' && builder.name.trim().length > 0 && builder.name.length <= 80
  && typeof builder.slug === 'string' && isProjectSlug(builder.slug))
  ?? [])
if (import.meta.dev) {
  watch([project, linkedBuilders], ([current, validBuilders]) => {
    if (current && validBuilders.length !== current.builders.length) {
      console.warn('[project] Invalid linked builders', {
        projectId: current.id,
        projectSlug: current.slug,
        linkedBuilderCount: current.builders.length,
        validBuilderCount: validBuilders.length,
      })
    }
  }, { immediate: true })
}

const shareOrigin = usePageMeta(() => seo.pages.product(project.value))
usePublicGraph(() => projectGraph(project.value))

// Keep error states inside the existing layout while returning a useful HTTP status.
if (import.meta.server && contentStatus.value === 'error') {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, notFound.value ? 404 : error.value?.statusCode === 503 ? 503 : 500)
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
    const url = new URL(`/product/${current.slug}`, shareOrigin).href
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
  <div class="w-full pb-8">
    <nav aria-label="Breadcrumb">
      <ol class="mb-8 flex min-w-0 items-center gap-2 text-xs">
        <li class="inline-flex shrink-0 items-center gap-2 text-catalog-muted-foreground">
          <NuxtLink to="/directory" class="inline-flex items-center gap-1.5 transition-colors hover:text-catalog-foreground">
            <UIcon name="i-lucide-folder-open" class="size-4" aria-hidden="true" />
            Directory
          </NuxtLink>
          <span aria-hidden="true">/</span>
        </li>
        <li class="truncate font-semibold tracking-tight text-catalog-foreground" aria-current="page">{{ project?.name || 'Project' }}</li>
      </ol>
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
        <UCard class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0" :ui="{ body: 'flex flex-col items-center gap-4 px-6 py-16 text-center sm:px-8' }">
          <UIcon name="i-lucide-folder-search" class="size-10 text-catalog-muted-foreground" aria-hidden="true" />
          <h1 class="text-[22px] font-semibold">Project not found</h1>
          <p class="text-catalog-muted-foreground">This project is unavailable or hasn’t been published yet.</p>
          <UButton to="/directory" color="neutral" variant="soft">Explore Projects</UButton>
        </UCard>
      </template>

      <div v-if="project" class="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div class="flex min-w-0 flex-col gap-8 lg:col-span-8">
          <UCard class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0" :ui="{ body: 'flex flex-col gap-6 p-6 sm:p-8' }">
            <div class="flex items-start justify-between gap-3 sm:gap-6" :class="{ 'flex-col sm:flex-row': project.websiteUrl }">
              <div class="flex min-w-0 items-start gap-4">
                <UAvatar
                  :src="project.logoUrl || undefined"
                  :alt="project.name"
                  :icon="projectCategoryIcon(project.category)"
                  class="size-12 shrink-0 rounded-xl bg-catalog-accent text-catalog-primary shadow-sm"
                  :ui="{ icon: 'size-6', image: 'rounded-xl object-cover' }"
                />
                <div class="min-w-0">
                  <h1 class="text-[26px] leading-[34px] font-bold tracking-tight wrap-anywhere sm:text-[32px] sm:leading-10">{{ project.name }}</h1>
                  <p v-if="project.tagline" class="mt-1.5 text-base leading-snug wrap-anywhere text-catalog-muted-foreground">{{ project.tagline }}</p>
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-3 sm:self-start">
                <UButton
                  v-if="project.websiteUrl"
                  :to="project.websiteUrl"
                  external
                  target="_blank"
                  rel="noopener noreferrer"
                  color="neutral"
                  class="bp-primary-action h-10 justify-center gap-2 rounded-lg bg-catalog-primary px-5 text-xs font-semibold text-catalog-primary-foreground transition-colors hover:bg-catalog-primary/90"
                  :data-outbound="project.id"
                  :data-slug="project.slug"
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
                  class="size-10 justify-center rounded-lg bg-catalog-muted text-catalog-foreground hover:bg-catalog-secondary"
                  @click="shareProject"
                />
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2">
              <UBadge color="neutral" variant="soft" class="gap-1.5 rounded-full bg-catalog-accent px-3 py-1 text-xs text-catalog-accent-foreground">
                <UIcon :name="projectCategoryIcon(project.category)" class="size-4 text-catalog-primary" aria-hidden="true" />
                {{ project.category }}
              </UBadge>
              <UBadge v-if="project.stage" color="neutral" variant="soft" class="gap-1.5 rounded-full px-3 py-1 text-xs" :class="stageStyles[project.stage].badge">
                <span class="size-2 rounded-full" :class="stageStyles[project.stage].dot" aria-hidden="true" />
                {{ project.stage }}
              </UBadge>
              <UBadge v-if="project.isOpenSource" color="neutral" variant="soft" class="gap-1.5 rounded-full bg-catalog-accent px-3 py-1 text-xs text-catalog-accent-foreground">
                <UIcon name="i-lucide-code-2" class="size-4 text-catalog-muted-foreground" aria-hidden="true" />
                Open Source
              </UBadge>
            </div>
            <p v-if="shareMessage" role="status" aria-live="polite" class="text-[13px]" :class="shareFeedback === 'error' ? 'text-catalog-destructive' : 'text-catalog-foreground'">{{ shareMessage }}</p>
          </UCard>

          <UCard class="overflow-hidden bp-surface rounded-[20px] border border-catalog-border bg-catalog-card ring-0" :ui="{ body: 'p-0 sm:p-0' }">
            <div class="relative aspect-[16/10] w-full overflow-hidden bg-catalog-secondary">
              <img
                v-if="project.previewImageUrl && !previewFailed"
                :src="project.previewImageUrl"
                :alt="`${project.name} preview`"
                class="h-full w-full object-scale-down object-center"
                @error="previewFailed = true"
              >
              <div v-else class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-catalog-muted-foreground">
                <UIcon name="i-lucide-image" class="size-10" aria-hidden="true" />
                <span class="text-[13px]">No preview image available</span>
              </div>
            </div>
          </UCard>

          <UCard class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0" :ui="{ body: 'flex flex-col gap-6 p-6 sm:p-8' }">
            <div class="flex items-center gap-3">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-catalog-primary/15 text-catalog-primary">
                <UIcon name="i-lucide-file-text" class="size-5" aria-hidden="true" />
              </span>
              <h2 class="text-[22px] font-semibold tracking-tight">About This Project</h2>
            </div>
            <div class="space-y-5 text-base leading-relaxed wrap-anywhere text-catalog-muted-foreground">
              <p v-for="(paragraph, index) in descriptionParagraphs" :key="index" class="whitespace-pre-line">{{ paragraph }}</p>
              <p v-if="descriptionParagraphs.length === 0" class="text-catalog-muted-foreground">A project description hasn’t been added yet.</p>
            </div>
          </UCard>
        </div>

        <div class="flex min-w-0 flex-col gap-6 lg:col-span-4">
          <UCard class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0" :ui="{ body: 'flex flex-col gap-4 p-6' }">
            <template v-if="linkedBuilders.length">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-lg font-semibold">Meet the Builder</h2>
                <UBadge color="neutral" variant="soft" class="gap-1 rounded-full bg-catalog-primary/20 px-2 py-0.5 text-[11px] font-medium text-catalog-primary">
                  <UIcon v-if="project.claimStatus === 'claimed'" name="i-lucide-circle-check" class="size-3" aria-hidden="true" />
                  {{ project.claimStatus === 'claimed' ? 'Claimed Project' : 'Unclaimed Project' }}
                </UBadge>
              </div>
              <div class="space-y-6 divide-y divide-catalog-border/40">
                <div v-for="(builder, index) in linkedBuilders" :key="builder.id" class="min-w-0 space-y-6" :class="index > 0 ? 'pt-6' : undefined">
                  <div class="flex items-center gap-4">
                    <UAvatar :src="builder.avatarUrl || undefined" :alt="builder.name" class="size-14 shrink-0 bg-catalog-muted text-catalog-muted-foreground shadow-sm" />
                    <div class="min-w-0">
                      <h3 class="text-lg font-bold wrap-anywhere">
                        <NuxtLink :to="`/builder/${builder.slug}`" class="transition-colors hover:text-catalog-primary">{{ builder.name }}</NuxtLink>
                      </h3>
                      <p class="mt-0.5 text-[13px] wrap-anywhere text-catalog-muted-foreground">@{{ builder.slug }}</p>
                    </div>
                  </div>
                  <UButton :to="`/builder/${builder.slug}`" :aria-label="`View ${builder.name}’s profile`" color="neutral" variant="soft" class="h-10 w-full justify-center gap-2 rounded-md bg-catalog-muted text-xs font-semibold text-catalog-foreground hover:bg-catalog-secondary">
                    View Builder Profile
                    <UIcon name="i-lucide-arrow-right" class="size-[18px]" aria-hidden="true" />
                  </UButton>
                </div>
              </div>
            </template>
            <template v-else-if="project.credit">
              <h2 class="text-lg font-semibold">Project credit</h2>
              <p class="font-medium wrap-anywhere">{{ project.credit.name }}</p>
              <UButton :to="`/manage/credit/${project.slug}`" block variant="outline">Claim this credit</UButton>
            </template>
            <template v-else>
              <div class="flex items-center gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-catalog-muted text-catalog-muted-foreground">
                  <UIcon name="i-lucide-shield-check" class="size-5" aria-hidden="true" />
                </span>
                <div class="min-w-0">
                  <h2 class="text-lg font-semibold">{{ project.claimStatus === 'claimed' ? 'Claimed Project' : 'Unclaimed Project' }}</h2>
                  <p class="mt-0.5 text-[13px] text-catalog-muted-foreground">No public Builder yet</p>
                </div>
              </div>
              <NuxtLink :to="{ path: '/submit', query: { type: 'builder', work: project.id } }" class="text-sm font-medium text-catalog-primary">Recommend a builder</NuxtLink>
            </template>
            <div v-if="project.credit" class="flex flex-wrap justify-between gap-3 border-t border-catalog-border pt-4 text-sm">
              <a v-if="project.credit.sourceUrl" :href="project.credit.sourceUrl" rel="noopener noreferrer" target="_blank" class="underline">Credit source</a>
              <NuxtLink :to="{ path: '/submissions', query: { target: 'credit', id: project.credit.id, action: 'removal' } }" class="underline">Request credit removal</NuxtLink>
            </div>
            <UButton :to="`/manage/project/${project.slug}`" block icon="i-lucide-badge-check" size="lg">
              {{ project.claimStatus === 'claimed' ? 'Manage or dispute this project' : 'Claim This Project' }}
            </UButton>
          </UCard>

        <div class="flex flex-wrap gap-3 text-sm text-catalog-primary">
          <NuxtLink :to="{ path: '/submissions', query: { target: 'project', id: project.id, action: 'update' } }">Suggest an update</NuxtLink>
          <NuxtLink :to="{ path: '/submissions', query: { target: 'project', id: project.id, action: 'removal' } }">Request removal</NuxtLink>
        </div>
          <UCard class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0" :ui="{ body: 'flex flex-col gap-5 p-6' }">
            <div class="flex items-center justify-between pb-1">
              <h2 class="text-lg font-semibold">Project Details</h2>
              <UIcon name="i-lucide-info" class="size-5 text-catalog-muted-foreground" aria-hidden="true" />
            </div>
            <dl class="flex flex-col divide-y divide-catalog-border/40 text-[13px]">
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Category</dt>
                <dd class="text-right font-medium">{{ project.category }}</dd>
              </div>
              <div v-if="project.kind" class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Product Type</dt>
                <dd class="text-right font-medium">{{ project.kind }}</dd>
              </div>
              <div v-if="project.stage" class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Stage</dt>
                <dd class="inline-flex items-center gap-1.5 font-semibold text-catalog-foreground">
                  <span class="size-1.5 rounded-full" :class="stageStyles[project.stage].dot" aria-hidden="true" />
                  {{ project.stage }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">License</dt>
                <dd class="text-right text-catalog-muted-foreground">Not specified</dd>
              </div>
              <div class="flex flex-col gap-2 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Tech Stack</dt>
                <dd class="text-catalog-muted-foreground">Not listed</dd>
              </div>
              <div v-if="project.publishedAt" class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Added</dt>
                <dd class="text-right font-medium"><time :datetime="project.publishedAt">{{ formatProjectPublishedAt(project.publishedAt) }}</time></dd>
              </div>
              <div v-if="project.updatedAt" class="flex items-center justify-between gap-4 py-3">
                <dt class="text-xs text-catalog-muted-foreground">Updated</dt>
                <dd class="text-right font-medium"><time :datetime="project.updatedAt">{{ formatProjectPublishedAt(project.updatedAt) }}</time></dd>
              </div>
              <div v-if="project.websiteUrl" class="flex items-center justify-between gap-4 py-3">
                <dt class="shrink-0 text-xs text-catalog-muted-foreground">Official Website</dt>
                <dd class="min-w-0">
                  <a :href="project.websiteUrl" target="_blank" rel="noopener noreferrer" class="inline-flex max-w-full items-center gap-1 font-medium text-catalog-primary transition-colors hover:underline" :data-outbound="project.id" :data-slug="project.slug">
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
