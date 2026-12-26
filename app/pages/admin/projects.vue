<script setup lang="ts">
import {
  projectCategories,
  projectKinds,
  projectStages,
  type ProjectListResponse,
} from '~~/shared/projects'
import {
  slugFromName,
  type SubmissionListData,
  type SubmissionPublic,
} from '~~/shared/submissions'
import { createAdminReviewSession } from '~/utils/admin-review-session'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

definePageMeta({ middleware: 'admin' })

usePageMeta(seo.pages.adminProjects)

type ReviewTab = 'pending' | 'published' | 'rejected'
type SubmissionListResponse = { success: true, data: SubmissionListData } | { success: false, data: null, code: string }

const requestFetch = useRequestFetch()
const tab = ref<ReviewTab>('pending')
const page = ref(1)
const pageSize = 20
const session = createAdminReviewSession()
const { selectedId, detail, detailError, action, formError } = toRefs(session.state)
const {
  name,
  slug,
  websiteUrl,
  tagline,
  description,
  logoUrl,
  previewImageUrl,
  category,
  kind,
  stage,
  isOpenSource,
  slugEdited,
} = toRefs(session.state.form)

const { data, status, refresh } = await useAsyncData('admin-project-review', async () => {
  const submissionStatus = tab.value === 'published' ? 'pending' : tab.value
  const [submissions, projects] = await Promise.all([
    requestFetch<SubmissionListResponse>('/api/admin/submissions', {
      query: {
        status: submissionStatus,
        page: tab.value === 'published' ? 1 : page.value,
        pageSize: tab.value === 'published' ? 1 : pageSize,
      },
    }),
    requestFetch<ProjectListResponse>('/api/admin/projects', {
      query: {
        page: tab.value === 'published' ? page.value : 1,
        pageSize: tab.value === 'published' ? pageSize : 1,
        sort: 'published',
      },
    }),
  ])
  if (!submissions.success || !projects.success) {
    throw createError({ statusCode: 500, statusMessage: 'Review list failed' })
  }
  return { submissions: submissions.data, projects: projects.data }
}, { watch: [tab, page] })

const counts = computed(() => data.value?.submissions.counts ?? { pending: 0, approved: 0, rejected: 0 })
const pendingRows = computed(() => tab.value === 'pending' ? data.value?.submissions.submissions ?? [] : [])
const rejectedRows = computed(() => tab.value === 'rejected' ? data.value?.submissions.submissions ?? [] : [])
const publishedRows = computed(() => data.value?.projects?.projects ?? [])
const listTotal = computed(() => tab.value === 'published'
  ? data.value?.projects?.total ?? 0
  : data.value?.submissions.total ?? 0)
const pageCount = computed(() => tab.value === 'published'
  ? data.value?.projects?.pageCount ?? 0
  : data.value?.submissions.pageCount ?? 0)

const formErrorCopy: Record<string, string> = {
  INVALID_PROJECT: 'Check the name, slug, website, and the selected category, kind, and stage.',
  SLUG_TAKEN: 'That slug is already used by another project.',
  URL_TAKEN: 'That website URL is already used by another project.',
  ALREADY_PUBLISHED: 'That website URL is already published.',
  NOT_PENDING: 'This submission was already reviewed.',
  NOT_FOUND: 'This submission no longer exists.',
  FORBIDDEN: 'You do not have access to review projects.',
  UNAUTHORIZED: 'Sign in again to continue.',
  PAYLOAD_TOO_LARGE: 'The review form is too large.',
}

function readErrorCode(error: unknown): string {
  if (typeof error === 'object' && error && 'data' in error) {
    const body = (error as { data?: { code?: unknown } }).data
    if (body && typeof body.code === 'string') return body.code
  }
  return 'INTERNAL_ERROR'
}

function formatWhen(iso: string | null) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    hourCycle: 'h23',
  }).format(date)} UTC`
}

function selectTab(next: string) {
  if (next !== 'pending' && next !== 'published' && next !== 'rejected') return
  if (!session.close()) return
  tab.value = next
  page.value = 1
}

function closeReview() {
  session.close()
}

watch(name, (value) => {
  if (slugEdited.value) return
  slug.value = slugFromName(value) ?? ''
})

function reviewBody() {
  return {
    name: name.value,
    slug: slug.value,
    websiteUrl: websiteUrl.value,
    tagline: tagline.value,
    description: description.value,
    logoUrl: logoUrl.value,
    previewImageUrl: previewImageUrl.value,
    category: category.value,
    kind: kind.value || null,
    stage: stage.value,
    isOpenSource: isOpenSource.value,
  }
}

async function openReview(id: string) {
  const token = session.open(id)
  if (token === null) return
  try {
    const result = await requestFetch<{ success: true, data: SubmissionPublic }>(`/api/admin/submissions/${id}`)
    session.applyDetail(token, result.data)
  }
  catch (error) {
    session.failDetail(token, formErrorCopy[readErrorCode(error)] ?? 'The submission could not be opened.')
  }
}

async function approve() {
  const submissionId = session.beginApprove()
  if (!submissionId) return
  const body = reviewBody()
  try {
    await requestFetch(`/api/admin/submissions/${submissionId}/approve`, {
      method: 'POST',
      body,
    })
  }
  catch (error) {
    const code = readErrorCode(error)
    session.finishAction({
      ok: false,
      message: formErrorCopy[code] ?? 'The project could not be published.',
    })
    return
  }
  try {
    await refresh()
  }
  catch {
    // The approval was stored. The list request reports its own error state.
  }
  session.finishAction({ ok: true })
}

async function reject() {
  const submissionId = session.beginReject()
  if (!submissionId) return
  try {
    await requestFetch(`/api/admin/submissions/${submissionId}/reject`, {
      method: 'POST',
      body: {},
    })
  }
  catch (error) {
    const code = readErrorCode(error)
    session.finishAction({
      ok: false,
      message: formErrorCopy[code] ?? 'The submission could not be rejected.',
    })
    return
  }
  try {
    await refresh()
  }
  catch {
    // The rejection was stored. The list request reports its own error state.
  }
  session.finishAction({ ok: true })
}
</script>

<template>
  <section class="flex w-full min-w-0 flex-col gap-6 pt-4 pb-8">
    <header>
      <h1 class="font-stitch-headline text-2xl font-bold tracking-tight text-stitch-on-surface">Project Management</h1>
      <p class="mt-1 max-w-2xl text-sm text-stitch-text-muted">
        Review submissions and manage projects published on building.pub.
      </p>
    </header>

    <div class="flex flex-wrap gap-2" role="tablist" aria-label="Project review">
      <button
        v-for="item in [
          { id: 'pending', label: 'Pending', count: counts.pending },
          { id: 'published', label: 'Published', count: data?.projects?.catalog.projects ?? 0 },
          { id: 'rejected', label: 'Rejected', count: counts.rejected },
        ]"
        :key="item.id"
        type="button"
        role="tab"
        class="rounded-lg px-3 py-2 text-sm transition-colors disabled:opacity-60"
        :class="tab === item.id ? 'bg-stitch-surface-container-low font-semibold text-stitch-on-surface' : 'text-stitch-text-muted hover:bg-stitch-surface-container-low'"
        :aria-selected="tab === item.id"
        :disabled="action !== ''"
        @click="selectTab(item.id)"
      >
        {{ item.label }}
        <span class="ml-1 text-stitch-text-muted">{{ item.count }}</span>
      </button>
    </div>

    <p v-if="status === 'pending'" role="status" class="text-sm text-stitch-text-muted">Loading projects…</p>
    <p v-else-if="status === 'error'" role="alert" class="text-sm text-[#410002]">The review list could not be loaded.</p>

    <div v-else class="overflow-hidden rounded-xl border border-stitch-border-subtle bg-stitch-surface-card">
      <div v-if="listTotal === 0" class="px-6 py-10 text-center">
        <p class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">Nothing in this tab</p>
        <p class="mt-1 text-sm text-stitch-text-muted">New records will show up here.</p>
      </div>
      <ul v-else-if="tab === 'pending'" class="divide-y divide-stitch-border-subtle">
        <li v-for="row in pendingRows" :key="row.id" class="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0">
            <p v-if="row.name" class="mb-1 text-sm font-semibold text-stitch-on-surface">{{ row.name }}</p>
            <a class="block truncate text-sm font-semibold text-stitch-on-surface underline-offset-2 hover:underline" :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a>
            <p v-if="row.tagline" class="mt-1 text-sm text-stitch-text-muted">{{ row.tagline }}</p>
            <p class="mt-1 text-xs text-stitch-text-muted">Submitted {{ formatWhen(row.submittedAt) }} · Pending</p>
          </div>
          <button type="button" class="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-stitch-primary-container px-4 text-sm font-semibold text-white disabled:opacity-60" :disabled="action !== ''" @click="openReview(row.id)">
            Review
          </button>
        </li>
      </ul>
      <ul v-else-if="tab === 'rejected'" class="divide-y divide-stitch-border-subtle">
        <li v-for="row in rejectedRows" :key="row.id" class="px-4 py-4">
          <a class="block truncate text-sm font-semibold text-stitch-on-surface underline-offset-2 hover:underline" :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a>
          <p class="mt-1 text-xs text-stitch-text-muted">Submitted {{ formatWhen(row.submittedAt) }} · Reviewed {{ formatWhen(row.reviewedAt) }} · Rejected</p>
        </li>
      </ul>
      <ul v-else class="divide-y divide-stitch-border-subtle">
        <li v-for="project in publishedRows" :key="project.id" class="px-4 py-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <a class="text-sm font-semibold text-stitch-on-surface underline-offset-2 hover:underline" :href="project.websiteUrl" target="_blank" rel="noopener noreferrer">{{ project.name }}</a>
            <span class="text-xs text-stitch-text-muted">{{ project.category }} · {{ project.stage }}</span>
          </div>
          <p class="mt-1 truncate text-xs text-stitch-text-muted">/{{ project.slug }} · {{ project.websiteUrl }}</p>
          <p v-if="project.tagline" class="mt-1 text-sm text-stitch-text-muted">{{ project.tagline }}</p>
        </li>
      </ul>
    </div>

    <div v-if="pageCount > 1" class="flex items-center justify-between gap-3 text-sm">
      <button type="button" class="rounded-lg px-3 py-2 text-stitch-text-muted disabled:opacity-40" :disabled="page <= 1" @click="page -= 1">Previous</button>
      <span class="text-stitch-text-muted">Page {{ page }} of {{ pageCount }}</span>
      <button type="button" class="rounded-lg px-3 py-2 text-stitch-text-muted disabled:opacity-40" :disabled="page >= pageCount" @click="page += 1">Next</button>
    </div>

    <section v-if="selectedId" class="rounded-xl border border-stitch-border-subtle bg-stitch-surface-card p-4 sm:p-6" aria-label="Review submission">
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">Review submission</h2>
          <p v-if="detail" class="mt-1 break-all text-sm text-stitch-text-muted">{{ detail.url }}</p>
        </div>
        <button type="button" class="text-sm text-stitch-text-muted disabled:opacity-60" :disabled="action !== ''" @click="closeReview">Close</button>
      </div>
      <p v-if="detailError" role="alert" class="text-sm text-[#410002]">{{ detailError }}</p>
      <dl v-if="detail" class="mb-4 grid grid-cols-1 gap-2 text-xs text-stitch-text-muted sm:grid-cols-2">
        <div><dt>Submission ID</dt><dd class="break-all">{{ detail.id }}</dd></div>
        <div><dt>Status</dt><dd>{{ detail.status }}</dd></div>
        <div><dt>Submitted</dt><dd>{{ formatWhen(detail.submittedAt) }}</dd></div>
        <div><dt>Reviewed</dt><dd>{{ formatWhen(detail.reviewedAt) }}</dd></div>
        <div><dt>Reviewed by</dt><dd>{{ detail.reviewedBy || '—' }}</dd></div>
      </dl>
      <form v-if="detail && !detailError" class="grid grid-cols-1 gap-4 md:grid-cols-2" @submit.prevent="approve">
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Name
          <input v-model="name" required maxlength="80" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Slug
          <input v-model="slug" required maxlength="80" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3" @input="slugEdited = true">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface md:col-span-2">
          Website URL
          <input v-model="websiteUrl" required type="url" maxlength="2000" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface md:col-span-2">
          Tagline
          <input v-model="tagline" maxlength="140" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface md:col-span-2">
          Description
          <textarea v-model="description" maxlength="2000" rows="4" class="rounded-lg border border-stitch-border-subtle bg-white px-3 py-2" />
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Logo URL
          <input v-model="logoUrl" type="url" maxlength="2000" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Preview Image URL
          <input v-model="previewImageUrl" type="url" maxlength="2000" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Category
          <select v-model="category" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
            <option v-for="item in projectCategories" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Kind
          <select v-model="kind" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
            <option value="">Not set</option>
            <option v-for="item in projectKinds" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-sm text-stitch-on-surface">
          Stage
          <select v-model="stage" class="h-11 rounded-lg border border-stitch-border-subtle bg-white px-3">
            <option v-for="item in projectStages" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="flex items-center gap-2 self-end text-sm text-stitch-on-surface">
          <input v-model="isOpenSource" type="checkbox" class="h-4 w-4">
          Is Open Source
        </label>
        <p v-if="formError" role="alert" class="text-sm text-[#410002] md:col-span-2">{{ formError }}</p>
        <div class="flex flex-wrap gap-2 md:col-span-2">
          <button type="submit" class="inline-flex h-11 items-center justify-center rounded-lg bg-stitch-primary-container px-4 text-sm font-semibold text-white disabled:opacity-60" :disabled="action !== ''">
            {{ action === 'approve' ? 'Publishing…' : 'Approve & Publish' }}
          </button>
          <button type="button" class="inline-flex h-11 items-center justify-center rounded-lg border border-stitch-border-subtle px-4 text-sm font-semibold text-stitch-on-surface disabled:opacity-60" :disabled="action !== ''" @click="reject">
            {{ action === 'reject' ? 'Rejecting…' : 'Reject Submission' }}
          </button>
        </div>
      </form>
      <p v-else-if="!detailError" role="status" class="text-sm text-stitch-text-muted">Loading submission…</p>
    </section>
  </section>
</template>
