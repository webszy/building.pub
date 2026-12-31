<script setup lang="ts">
import { authorDraft } from '~/utils/web-author'
import { discoverProjects } from '~/data/discover-feed'
import type { DiscoverFilters } from '~~/shared/discover'
import type { ContentStatus } from '~/types/design-system'
import type { SubmissionDraft } from '~~/shared/submissions'
import { submissionDraftErrors } from '~~/shared/submissions'
import { projectCategories, projectKinds, projectStages } from '~~/shared/projects'

useSeoMeta({ title: 'Design system — local development', robots: 'noindex, nofollow' })
const status = ref<ContentStatus>('ready')
const statuses: ContentStatus[] = ['ready', 'loading', 'empty', 'error']
const retries = ref(0)
const accepted = ref(false)
const discover = reactive({
  filters: { category: '', stage: '' } as DiscoverFilters,
  projects: [...discoverProjects],
  resetFilters() { discover.filters = { category: '', stage: '' } },
  hide(id: string) { discover.projects = discover.projects.filter(project => project.id !== id) },
})
const demoAuthor = ref(authorDraft())
const metrics = [{ id: 'sample', label: 'Example value', value: 0, description: 'Fixture data, not a live account.' }]
const details = [{ id: 'version', label: 'Nuxt UI', value: '4.10.0' }, { id: 'empty', label: 'Missing value', value: null }]
const features = [{ id: 'reuse', title: 'Reuse existing UI', description: 'Compose Nuxt UI primitives with documented project recipes.', icon: 'i-lucide-blocks' }]
const questions = [{ value: 'native', label: 'When should I use Nuxt UI directly?', content: 'For buttons, forms, modals, tables and other primitives. These recipes solve composition and content states.' }]
const submitExampleStep = ref<'begin' | 'process' | 'done'>('begin')
const submitExampleDraft = reactive<SubmissionDraft>({ projectUrl: 'https://example.com', name: 'Local fixture', tagline: 'A preview only', description: '', logoUrl: '', previewImageUrl: '', category: 'Developer Tools', stage: 'Building' })
const submitExampleReceipt = { id: '11111111-2222-4333-8444-555555555555', status: 'pending' as const, submittedAt: '2026-11-07T00:00:00.000Z', name: 'Local fixture', projectUrl: 'https://example.com' }
function updateSubmitExample(field: keyof SubmissionDraft, value: string) {
  if (field === 'category') submitExampleDraft.category = projectCategories.find(item => item === value) ?? ''
  else if (field === 'kind') submitExampleDraft.kind = projectKinds.find(item => item === value) ?? ''
  else if (field === 'stage') submitExampleDraft.stage = projectStages.find(item => item === value) ?? ''
  else submitExampleDraft[field] = value
}
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-12 pb-12">
    <header class="space-y-4">
      <p class="text-sm font-semibold text-primary">Local component workbench</p>
      <h1 class="text-3xl font-bold text-highlighted">AI-ready design system</h1>
      <p class="text-muted">Fixture data only. This route is registered exclusively by nuxt dev.</p>
      <NuxtLink to="/" class="text-primary underline">Back to the app</NuxtLink>
    </header>
    <section class="space-y-4" aria-labelledby="native-heading">
      <h2 id="native-heading" class="text-xl font-semibold">Native Nuxt UI and theme</h2>
      <div class="flex flex-wrap gap-3">
        <UButton>Primary</UButton><UButton variant="outline">Outline</UButton>
        <UButton loading>Loading</UButton><UButton disabled>Disabled</UButton>
      </div>
      <UAlert title="Information" description="Semantic info color and shared radius." />
      <UAlert color="success" title="Success" />
      <UAlert color="warning" title="Warning" />
    </section>
    <section class="space-y-4" aria-labelledby="state-heading">
      <h2 id="state-heading" class="text-xl font-semibold">Content states</h2>
      <div class="flex flex-wrap gap-2" role="group" aria-label="Content state">
        <UButton v-for="item in statuses" :key="item" :variant="status === item ? 'solid' : 'outline'" :aria-pressed="status === item" @click="status = item">{{ item }}</UButton>
      </div>
      <UiAsyncState :status="status" retry-label="Try again" error-description="A safe, user-facing message." @retry="retries++; status = 'ready'">
        <UCard>Ready content. Retry count: {{ retries }}</UCard>
      </UiAsyncState>
    </section>
    <section class="space-y-4" aria-labelledby="metric-heading">
      <h2 id="metric-heading" class="text-xl font-semibold">UiMetricGrid</h2>
      <UiMetricGrid label="Example metrics" :items="metrics" :status="status" />
    </section>
    <section class="space-y-4" aria-labelledby="detail-heading">
      <h2 id="detail-heading" class="text-xl font-semibold">UiDetailList — scoped slot</h2>
      <UCard>
        <UiDetailList label="Package details" :items="details" :status="status">
          <template #value="{ item }"><UBadge v-if="item.id === 'version'" variant="soft">{{ item.value }}</UBadge><span v-else>Not configured</span></template>
        </UiDetailList>
      </UCard>
    </section>
    <section aria-label="MarketingFeatureGrid">
      <MarketingFeatureGrid label="Example features" :items="features" :status="status">
        <template #footer><UButton to="/" variant="outline">View app</UButton></template>
      </MarketingFeatureGrid>
    </section>
    <MarketingFaqSection title="MarketingFaqSection" :items="questions" :status="status">
      <template #footer><p class="text-sm text-muted">Use the answer slot for rich, trusted content.</p></template>
    </MarketingFaqSection>
    <section class="grid gap-4 sm:grid-cols-2" aria-label="Homepage examples">
      <HomeSubmissionCard />
      <div v-if="discoverProjects[0]" class="aspect-[2.2] overflow-hidden rounded-xl">
        <HomeProjectCover :project="discoverProjects[0]" spotlight />
      </div>
    </section>
    <section aria-label="Discover components" class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-xl font-semibold">Discover feed</h2>
        <DiscoverFilters :filters="discover.filters" @apply="discover.filters = $event" @reset="discover.resetFilters" />
      </div>
      <DiscoverFeed
        :projects="status === 'empty' ? [] : discover.projects.slice(0, 2)"
        :error="status === 'error'"
        :loading="status === 'loading'"
        :has-more="false"
        @load-more="status = 'ready'"
        @hide="discover.hide"
        @reset="discover.resetFilters(); status = 'ready'"
      />
    </section>
    <section aria-label="Policy document example">
      <UiPolicyDocument page="/privacy">
        <h2 id="requests">Privacy requests</h2>
        <p>Example section for checking the document layout and navigation.</p>
      </UiPolicyDocument>
    </section>
    <section aria-label="Submit components" class="space-y-4">
      <h2 class="text-xl font-semibold">Submit flow — fixture only, no requests or persistence</h2>
      <SubmitAuthor :draft="demoAuthor" :builders="[]" :required="false" work="Example" @update="demoAuthor = $event" />
      <SubmitReceipts :tickets="[submitExampleReceipt].map(item => ({ ...item, kind: 'project' as const }))" />
      <DiscoverProjectCard v-if="discoverProjects[0]" :project="discoverProjects[0]" preview />
      <div class="flex gap-2">
        <UButton v-for="step in (['begin', 'process', 'done'] as const)" :key="step" variant="outline" @click="submitExampleStep = step">{{ step }}</UButton>
      </div>
      <SubmitBegin v-if="submitExampleStep === 'begin'" :project-url="submitExampleDraft.projectUrl" :extraction-status="status === 'loading' ? 'loading' : status === 'error' ? 'error' : 'idle'" :error="status === 'error' ? 'Fixture extraction error' : ''" @update-url="submitExampleDraft.projectUrl = $event" @extract="submitExampleStep = 'process'" @manual="submitExampleStep = 'process'" />
      <SubmitProcess v-else-if="submitExampleStep === 'process'" :draft="submitExampleDraft" :errors="submissionDraftErrors(submitExampleDraft)" :extraction-status="status === 'loading' ? 'loading' : 'success'" :extraction-error="status === 'error' ? 'Fixture extraction error' : ''" extraction-notice="Local fixture; no website has been fetched." :submitting="false" :submit-disabled="!accepted" :submission-error="status === 'error' ? 'Fixture submission error' : ''" @update="updateSubmitExample" @back="submitExampleStep = 'begin'" @submit="submitExampleStep = 'done'">
        <template #author><UiParticipationConsent v-model="accepted" class="md:col-span-2" /></template>
      </SubmitProcess>
      <SubmitDone v-else :submission="submitExampleReceipt" @another="submitExampleStep = 'begin'" />
    </section>
  </div>
</template>
