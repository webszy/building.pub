<script setup lang="ts">
import { submissionDraftErrors, SUBMISSION_URL_MAX, type SubmissionDraft } from '~~/shared/submissions'
import type { ProjectPublic } from '~~/shared/projects'
import { authorDraft, authorInput, validateAuthor } from '~/utils/web-author'
import SubmitBegin from '~/components/submit/submit_begin.vue'
import { createSubmitSession } from '~/utils/submit-session'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

definePageMeta({ key: route => route.fullPath })
const { query } = useRoute()
const builderEntry = query.type === 'builder'
usePageMeta(() => builderEntry ? {
  ...seo.pages.submit, title: 'Submit a Builder · building.pub',
  description: 'Recommend a builder and a public project for editorial review.', robots: 'noindex, follow',
} : seo.pages.submit)
if (import.meta.server) useResponseHeader('cache-control').value = 'private, no-store'
const { owner, busy, send, tickets, reset, error } = useWebIntake()
const author = ref(authorDraft(builderEntry))
const adding = ref(!builderEntry)
const openSource = ref(false)
const adultTermsAccepted = ref(false)
const initialWork = builderEntry && typeof query.work === 'string' && /^[\w.-]{1,128}$/.test(query.work) ? query.work : ''
const workId = ref('')
const duplicate = ref<ProjectPublic | null>(null)
const { data: directory, status: directoryStatus } = await useFetch('/api/builders')
const builders = computed(() => directory.value?.data?.builders ?? [])
const search = ref('')
const { data: catalog, status: workStatus } = await useFetch('/api/projects', {
  query: { pageSize: 50, q: search }, immediate: builderEntry,
})
const works = computed(() => catalog.value?.data?.projects ?? [])
// The select clears its search on close. Preserve a result outside the first page.
const work = ref<ProjectPublic | null>(null)
const choices = computed(() => {
  const rows = [...works.value]
  if (work.value && !rows.some(row => row.id === work.value?.id)) rows.unshift(work.value)
  return rows.map(row => ({ label: row.name + ' · /' + row.slug, value: row.id }))
})
async function selectWork(id: string) {
  work.value = works.value.find(row => row.id === id) ?? null
  if (!id || work.value) return
  try {
    const result = await $fetch('/api/submissions/match', { method: 'POST', body: { projectId: id }, retry: 0 })
    if (id === workId.value) work.value = result.data
  } catch {
    if (id === workId.value) error.value = 'Could not load this project. Search for it again.'
  }
}
watch(workId, selectWork, { flush: 'sync' })
const session = createSubmitSession({
  extract: (url, signal) => $fetch<unknown>('/api/metadata/extract', { method: 'POST', body: { url }, signal, retry: 0 }),
  async submit(project, signal) {
    const receipt = await send({ project, adultTermsAccepted: adultTermsAccepted.value, openSource: openSource.value, ...authorInput(author.value) },
      author.value.mode === 'New builder' ? 2 : 1, signal)
    if (!receipt) throw new Error('Submission failed')
    return { success: true, data: { ...receipt, status: 'pending' } }
  },
})
const { state } = session
const errors = computed(() => submissionDraftErrors(state.draft))
const checking = ref(false)
let check = 0
async function begin(manual: boolean) {
  const current = ++check
  error.value = ''
  const projectUrl = state.draft.projectUrl
  if (errors.value.projectUrl) {
    checking.value = false
    return session.manual()
  }
  checking.value = true
  duplicate.value = null
  try {
    const result = await $fetch('/api/submissions/match', { method: 'POST', body: { projectUrl }, retry: 0 })
    if (current !== check || state.draft.projectUrl !== projectUrl) return
    if (result.data) {
      duplicate.value = result.data
      session.back()
    }
    else if (manual) session.manual()
    else await session.extract()
  } catch {
    if (current === check) {
      state.extractionStatus = 'error'
      state.extractionError = 'Could not check this URL. Try again.'
    }
  } finally {
    if (current === check) checking.value = false
  }
}
function reuseWork() {
  if (!duplicate.value) return
  workId.value = duplicate.value.id
  search.value = duplicate.value.name
  adding.value = false
  duplicate.value = null
}
function submit() {
  if (!adultTermsAccepted.value) {
    error.value = 'Confirm your age and acceptance of the terms before submitting.'
    return
  }
  const issue = validateAuthor(author.value, builderEntry)
  error.value = issue
  if (issue) return
  if (!adding.value) {
    if (!work.value || work.value.credit || work.value.builders.length) {
      error.value = 'Choose a public project without a verified builder.'
      return
    }
    void send({ projectId: work.value.id, adultTermsAccepted: adultTermsAccepted.value, ...authorInput(author.value) })
  } else void session.submit()
}

// Never persist reviewer-only fields, private codes, files or URLs with query strings.
const prefill = typeof query.projectUrl === 'string' && query.projectUrl.length <= SUBMISSION_URL_MAX ? query.projectUrl.trim() : ''
const profileUrl = typeof query.profileUrl === 'string' ? query.profileUrl.slice(0, 2000) : ''
if (prefill) session.update('projectUrl', prefill)
const safeUrl = (url: string) => /[?#@]/.test(url) ? '' : url
const storage = computed(() => ['building.pub:submit:v2', owner.value, builderEntry ? 'builder' : 'project',
  safeUrl(prefill), initialWork].join(':'))
const temporary = ref(false)
let hydrated = false
function removeDraft() {
  try { sessionStorage.removeItem(storage.value) } catch { temporary.value = true }
}
function clear() {
  hydrated = false
  check++
  checking.value = false
  reset()
  session.reset()
  author.value = authorDraft(builderEntry)
  workId.value = search.value = ''
  openSource.value = false
  adultTermsAccepted.value = false
  adding.value = !builderEntry
  duplicate.value = null
  removeDraft()
  hydrated = true
}
function restore() {
  if (!owner.value) return
  hydrated = false
  session.reset()
  author.value = authorDraft(builderEntry)
  author.value.sourceUrl = profileUrl
  workId.value = initialWork
  search.value = ''
  duplicate.value = null
  openSource.value = false
  adultTermsAccepted.value = false
  adding.value = !builderEntry
  if (prefill) session.update('projectUrl', prefill)
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage.value) || 'null')
    if (saved) {
      for (const field of [...Object.keys(state.draft), 'kind'] as (keyof SubmissionDraft)[]) {
        if (saved.project[field] && typeof saved.project[field] === 'string') session.update(field, saved.project[field])
      }
      for (const field of Object.keys(author.value.profile)) {
        if (typeof saved.profile[field] === 'string') Object.assign(author.value.profile, { [field]: saved.profile[field] })
      }
      author.value.mode = saved.mode
      author.value.builderId = saved.builderId
      workId.value = saved.workId
      adding.value = saved.adding
      openSource.value = saved.openSource
      if (saved.details && adding.value) session.manual()
    }
  } catch { temporary.value = true }
  hydrated = true
}
onMounted(restore)
watch(owner, (value, previous) => {
  if (previous) window.location.reload()
  else if (value) restore()
})
watch([() => state.draft, () => state.step, author, adding, openSource, workId], () => {
  if (!hydrated || tickets.value.length || !owner.value) return
  const { mode, builderId, profile } = author.value
  const draft = { mode, builderId, profile, project: state.draft, adding: adding.value, openSource: openSource.value,
    workId: workId.value, details: state.step === 'process' }
  try {
    sessionStorage.setItem(storage.value, JSON.stringify(draft, (key, value) =>
      key.endsWith('Url') && typeof value === 'string' ? safeUrl(value) : value))
  } catch { temporary.value = true }
}, { deep: true, flush: 'sync' })
watch(tickets, (rows) => {
  if (!rows.length) return
  removeDraft()
  document.querySelector('.site-content > .overflow-y-auto')?.scrollTo({ top: 0 })
})
onBeforeUnmount(() => { hydrated = false; check++; session.dispose() })
</script>

<template>
  <div class="bp-submit-flow">
    <nav class="mx-auto flex max-w-[720px] flex-wrap items-center gap-2" aria-label="Submit">
      <UButton to="/submit" :variant="builderEntry ? 'outline' : 'solid'">Submit Project</UButton>
      <UButton to="/submit?type=builder" :variant="builderEntry ? 'solid' : 'outline'">Submit Builder</UButton>
      <UButton to="/submissions" variant="link">My submissions</UButton>
      <UButton v-if="!tickets.length" variant="ghost" color="neutral" :disabled="busy" @click="clear">Clear draft</UButton>
    </nav>
    <SubmitReceipts v-if="tickets.length" :tickets="tickets" />
    <template v-else>
      <p class="mx-auto mt-3 max-w-[720px] text-xs text-catalog-muted-foreground">
        {{ temporary ? 'Draft storage unavailable.' : 'Public fields are saved in this tab. Private details and sources must be re-entered.' }}
      </p>
      <p v-if="directoryStatus === 'error'" role="alert">Builder directory unavailable. Retry later or submit a project without a builder.</p>
      <form v-if="!adding" class="mx-auto my-6 max-w-[720px] space-y-5 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-8" @submit.prevent="submit">
        <h1 class="text-2xl font-bold tracking-tight">Submit a Builder</h1>
        <p class="text-sm text-catalog-muted-foreground">Recommend someone or submit your own profile. New profiles need a verified credit on a public project.</p>
        <UFormField label="Published project" required>
          <USelectMenu v-model="workId" v-model:search-term="search" :items="choices" value-key="value" placeholder="Search projects" :loading="workStatus === 'pending'" ignore-filter class="w-full" />
        </UFormField>
        <p v-if="workStatus === 'error'" role="alert">Project search unavailable. Please retry.</p>
        <p v-if="work && (work.credit || work.builders.length)" class="text-sm">Already credited. <NuxtLink :to="'/product/' + work.slug" class="underline">Suggest an update on the project page</NuxtLink></p>
        <UButton variant="outline" icon="i-lucide-plus" @click="adding = true">Add a first project</UButton>
        <fieldset :disabled="busy">
          <SubmitAuthor :draft="author" :builders="builders" required :work="work?.name || ''" @update="Object.assign(author, $event)" />
        </fieldset>
        <UiParticipationConsent v-model="adultTermsAccepted" :disabled="busy" />
        <p v-if="error" role="alert" class="text-error">{{ error }}</p>
        <UButton type="submit" :loading="busy" :disabled="!adultTermsAccepted || !owner || !!work?.credit || !!work?.builders.length">Submit for review</UButton>
      </form>
      <template v-else>
        <UButton v-if="builderEntry" variant="link" :disabled="busy" @click="session.back(); adding = false">Back to builder</UButton>
        <div v-if="duplicate" class="mx-auto mt-6 max-w-[720px] space-y-3 rounded-xl border border-catalog-border p-5">
          <p>{{ duplicate.name }} is already listed.</p>
          <div class="flex flex-wrap gap-3">
            <UButton :to="'/product/' + duplicate.slug">View Project</UButton>
            <UButton :to="{ path: '/submissions', query: { target: 'project', id: duplicate.id, action: 'update' } }" variant="outline">Suggest an update</UButton>
            <UButton v-if="!duplicate.credit && !duplicate.builders.length && builderEntry" @click="reuseWork">Use this project</UButton>
            <UButton v-else-if="!duplicate.credit && !duplicate.builders.length" :to="{ path: '/submit', query: { type: 'builder', work: duplicate.id } }">Recommend a builder</UButton>
          </div>
        </div>
        <SubmitBegin
          v-if="state.step === 'begin'" :project-url="state.draft.projectUrl"
          :extraction-status="checking ? 'loading' : state.extractionStatus" :error="state.extractionError"
          @update-url="duplicate = null; session.update('projectUrl', $event)" @extract="begin(false)" @manual="begin(true)"
        />
        <SubmitProcess
          v-else-if="state.step === 'process'" :draft="state.draft" :errors="errors"
          :extraction-status="state.extractionStatus" :extraction-error="state.extractionError"
          :extraction-notice="state.extractionNotice" :submitting="busy || state.submissionStatus === 'submitting'"
          :submission-error="error || state.submissionError" :submit-disabled="!owner || !adultTermsAccepted"
          @update="session.update" @back="session.back" @retry="begin(false)" @submit="submit"
        >
          <template #preview>
            <div v-if="state.draft.stage && state.draft.category && state.draft.name" class="space-y-3">
              <DiscoverProjectCard
                preview
                :project="{
                  id: '', slug: '', name: state.draft.name, tagline: state.draft.tagline, stage: state.draft.stage,
                  category: state.draft.category, logoUrl: errors.logoUrl ? null : state.draft.logoUrl,
                  coverUrl: errors.previewImageUrl ? null : state.draft.previewImageUrl, claimStatus: 'unclaimed', builder: null,
                }"
              />
              <h2 class="font-semibold">About This Project</h2>
              <p class="whitespace-pre-line wrap-anywhere">{{ state.draft.description }}</p>
              <p class="text-sm">{{ state.draft.category }} · {{ state.draft.kind || 'Type not specified' }} {{ openSource ? '· Open source' : '' }}</p>
            </div>
            <p v-else>Enter a project name, category and stage to see your card.</p>
          </template>
          <template #author>
            <UCheckbox v-model="openSource" label="Open source" description="Subject to editorial verification." />
            <SubmitAuthor :draft="author" :builders="builders" :required="builderEntry" :work="state.draft.name" @update="Object.assign(author, $event)" />
            <UiParticipationConsent v-model="adultTermsAccepted" :disabled="busy" class="md:col-span-2" />
          </template>
        </SubmitProcess>
      </template>
    </template>
  </div>
</template>
