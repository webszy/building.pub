<script setup lang="ts">
import { builderTypes, identityLinks, type BuilderProfile } from '~~/shared/builders'
import {
  normalizeProjectUrl,
  submissionStatuses,
  type SubmissionStatus,
  projectCategories,
  projectKinds,
  projectStages,
  type ProjectListResponse,
} from '~~/shared/projects'
import {
  slugFromName,
  type AdminSubmissionListData,
  type AdminSubmission,
} from '~~/shared/submissions'
import { isContactSourceUrl, isNotificationEmail } from '~~/shared/submission-email'
import { claimLabels, type AdminClaim, type ClaimState } from '~~/shared/claims'
import { createAdminReviewSession } from '~/utils/admin-review-session'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

definePageMeta({ middleware: 'admin' })

usePageMeta(seo.pages.adminProjects)

type ReviewTab = 'pending' | 'published' | 'rejected'
type SubmissionListResponse = { success: true, data: AdminSubmissionListData } | { success: false, data: null, code: string }

const requestFetch = useRequestFetch()
const route = useRoute()
const sections = ['Overview', 'Projects', 'Builders', 'Credits', 'Claims', 'Requests', 'Publication', 'Analytics'] as const
type Section = typeof sections[number]
const section = ref<Section>(route.query.project ? 'Projects' : route.query.builder ? 'Builders' : 'Overview')
const { data: overview, status: overviewStatus, refresh: reloadOverview } = await useFetch('/api/admin/overview', {
  immediate: section.value === 'Overview',
})
const snapshot = computed(() => overview.value?.data)
const number = new Intl.NumberFormat('en-US')
const overviewMetrics = computed(() => {
  const row = snapshot.value
  if (!row) return []
  return [
    { id: 'projects', label: 'Public projects', value: number.format(row.projects), description: `+${number.format(row.newProjects)} first published today` },
    { id: 'builders', label: 'Public builders', value: number.format(row.builders), description: `+${number.format(row.newBuilders)} first published today` },
    { id: 'views', label: 'Page views today', value: number.format(row.pageViews), description: 'Public pages · consenting visitors' },
  ]
})
const queues = computed(() => {
  const row = snapshot.value
  if (!row) return []
  return [
    { section: 'Projects', label: 'Project submissions', icon: 'i-lucide-box', count: row.projectReviews },
    { section: 'Builders', label: 'Builder submissions', icon: 'i-lucide-users', count: row.builderReviews },
    { section: 'Credits', label: 'Credits and sources', icon: 'i-lucide-link', count: row.credits },
    { section: 'Claims', label: 'Management claims', icon: 'i-lucide-key-round', count: row.claims },
    { section: 'Claims', label: 'Identity checks', icon: 'i-lucide-badge-check', count: row.identities, identity: true },
    { section: 'Requests', label: 'Corrections, removals and privacy', icon: 'i-lucide-inbox', count: row.requests },
    { section: 'Publication', label: 'Publication changes', icon: 'i-lucide-file-pen-line', count: row.changes },
  ] satisfies { section: Section, label: string, icon: string, count: number, identity?: boolean }[]
})
const reviewTotal = computed(() => queues.value.reduce((total, queue) => total + queue.count, 0))
const overviewTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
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
}, { watch: [tab, page], immediate: section.value === 'Projects' })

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
  ALREADY_PENDING: 'This URL is already in the pending queue.',
  INVALID_BODY: 'Check the profile, source, review note and evidence.',
  BUILDER_CONFLICT: 'Check existing profiles, pending slugs, social links and verified credits.',
  RATE_LIMITED: 'Too many submissions. Please wait before retrying.',
  NO_PUBLIC_PROJECT: 'Choose a published project.',
  INVALID_PROJECT: 'Check the name, slug, website, and the selected category, kind, and stage.',
  SLUG_TAKEN: 'That slug is already used by another project.',
  URL_TAKEN: 'That website URL is already used by another project.',
  ALREADY_PUBLISHED: 'That website URL is already published.',
  STALE_REVISION: 'The submission changed. Reopen it before reviewing.',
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

const officialEmail = ref('')
const contactSource = ref('')
const contactVerified = ref(false)
const validContact = computed(() => isNotificationEmail(officialEmail.value) && isContactSourceUrl(contactSource.value))
watch([officialEmail, contactSource], () => { contactVerified.value = false })

async function openReview(id: string) {
  feedback.value = ''
  const token = session.open(id)
  if (token === null) return
  contactVerified.value = false
  officialEmail.value = contactSource.value = ''
  reviewNote.value = existingProjectId.value = notice.value = lastWork.value = ''
  try {
    const result = await requestFetch<{ success: true, data: AdminSubmission }>(`/api/admin/submissions/${id}`)
    if (session.applyDetail(token, result.data)) {
      officialEmail.value = result.data.contactCandidate?.email ?? ''
      contactSource.value = result.data.contactCandidate?.contactSourceUrl ?? ''
      isOpenSource.value = webInfo(id)?.openSource ?? false
      existingProjectId.value = result.data.projectId ?? ''
      await nextTick()
      document.getElementById('project-review')?.scrollIntoView({ block: 'start' })
    }
  }
  catch (error) {
    session.failDetail(token, formErrorCopy[readErrorCode(error)] ?? 'The submission could not be opened.')
  }
}

async function approve() {
  const submissionId = session.beginApprove()
  if (!submissionId) return
  const confirmedContact = detail.value?.contactCandidate && contactVerified.value && validContact.value
    ? { email: officialEmail.value, contactSourceUrl: contactSource.value } : undefined
  const body = { ...reviewBody(), confirmedContact, revision: detail.value?.revision, feedback: feedback.value,
    reviewNote: reviewNote.value, existingProjectId: existingProjectId.value || null }
  try {
    const result = await requestFetch<{ data: { projectId: string } }>(`/api/admin/submissions/${submissionId}/approve`, {
      method: 'POST',
      body,
    })
    lastWork.value = result.data.projectId
    notice.value = 'Project approved. Review suggested authors under Builders or Credits.'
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
    await Promise.all([refresh(), reloadResources(), reloadQueue()])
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
      body: { revision: detail.value?.revision, feedback: feedback.value, reviewNote: reviewNote.value },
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
    await Promise.all([refresh(), reloadResources(), reloadQueue()])
  }
  catch {
    // The rejection was stored. The list request reports its own error state.
  }
  session.finishAction({ ok: true })
}

const reviewNote = ref('')
const existingProjectId = ref('')
const newUrl = ref('')
const notice = ref('')
const issue = ref('')
const busy = ref(false)
const lastWork = ref('')
const builderPage = ref(1)
const builderStatus = ref<SubmissionStatus>('pending')
const { data: resources, refresh: reloadResources, error: resourceError } = await useFetch('/api/admin/resources', {
  immediate: section.value !== 'Overview',
})
const { data: queue, refresh: reloadQueue, error: queueError } = await useFetch('/api/admin/builder-submissions', {
  query: { status: builderStatus, page: builderPage, pageSize }, immediate: false,
})
type Entry = NonNullable<NonNullable<typeof queue.value>['data']>['items'][number]
const feedback = ref('')
const decisions = reactive<Record<string, string>>({})
const webInfo = (id: string) => resources.value?.data?.web.find(row => row.id === id)
const requests = computed(() => resources.value?.data?.web.filter(item => item.decision)
  .sort((a, b) => Number(b.decision === 'pending') - Number(a.decision === 'pending')) ?? [])
function creditLabel(id: string | null) {
  const link = credits.value.find(row => row.creditId === id)
  return link ? `${link.publicName ?? profileById(link.builderId)?.name} on ${workById(link.projectId)?.name}` : 'Credit no longer linked'
}
function resolveRequest(item: (typeof requests.value)[number]) {
  if (item.kind === 'removal' && !window.confirm(`I verified the requester's authority. Remove this ${item.targetType} now?`)) return
  feedback.value = item.detached ? 'Reviewed' : decisions[item.id] || ''
  return followUp(item.id, 'resolve')
}
function origin(id: string) {
  const web = webInfo(id)
  if (web) return ['Web', web.relationship, 'Batch ' + web.batchId, web.contact].filter(Boolean).join(' · ')
  const agent = resources.value?.data?.agents.find(row => row.id === id)
  return agent ? 'Agent · ' + (agent.batchId ?? agent.id) : 'Legacy / manual'
}
function finishPrivacyReview(id: string) {
  return perform(async () => {
    await requestFetch('/api/admin/follow-up', { method: 'POST', body: { id, action: 'profile-reviewed' } })
    await reloadResources()
  })
}
function followUp(id: string, decision: 'request' | 'resolve' | 'decline', revision?: number) {
  return perform(async () => {
    await requestFetch('/api/admin/follow-up', { method: 'POST', body: { id, action: decision, revision, feedback: feedback.value } })
    feedback.value = ''
    builderForm.value = false
    session.close()
    notice.value = 'Feedback saved.'
    await Promise.all([refresh(), reloadQueue(), reloadResources()])
  })
}
const works = computed(() => resources.value?.data?.works ?? [])
const profiles = computed(() => resources.value?.data?.profiles ?? [])
const credits = computed(() => resources.value?.data?.credits ?? [])
const workOptions = computed(() => works.value.filter(row => row.publishedAt && Date.parse(row.publishedAt) <= Date.now())
  .map(row => ({ label: `${row.name} · /${row.slug}`, value: row.id })))
const profileOptions = computed(() => profiles.value.map(row => ({ label: `${row.name} · @${row.slug}`, value: row.id })))
const workById = (id?: string | null) => works.value.find(row => row.id === id)
const profileById = (id?: string | null) => profiles.value.find(row => row.id === id)
const isVisible = (id: string) => Date.parse(profileById(id)?.publishedAt ?? '') <= Date.now() && credits.value.some(row => row.builderId === id && workOptions.value.some(work => work.value === row.projectId))
const similar = (left: string, right: string) => {
  const a = left.trim().toLowerCase()
  const b = right.trim().toLowerCase()
  return !!a && !!b && (a.includes(b) || b.includes(a))
}
const workMatches = computed(() => {
  let url = ''
  try { url = normalizeProjectUrl(websiteUrl.value) } catch { /* Incomplete input */ }
  return works.value.filter(row => row.slug === slug.value || row.normalizedUrl === url || similar(row.name, name.value))
})
const editing = ref<Entry | null>(null)
const builderForm = ref(false)
const emptyProfile = (): BuilderProfile => ({ name: '', slug: '', type: 'Person' })
const profile = ref(emptyProfile())
const profileFields = [
  ['headline', 'Headline'], ['avatarUrl', 'Avatar URL'], ['websiteUrl', 'Website'],
  ['githubUrl', 'GitHub'], ['xUrl', 'X'], ['linkedinUrl', 'LinkedIn'],
] as const
const source = ref('')
const proof = ref('')
const chosenWork = ref('')
const existingBuilderId = ref('')
const builderNote = ref('')
const builderMatches = computed(() => {
  const links = identityLinks(profile.value)
  return profiles.value.filter(row => row.slug === profile.value.slug || similar(row.name, profile.value.name)
    || identityLinks(row).some(link => links.includes(link)))
})
const creditWork = ref('')
const creditBuilder = ref('')
const proofText = ref('')
const publicSource = ref('')
watch([creditWork, creditBuilder], () => { publicSource.value = '' }, { flush: 'sync' })
const currentCredit = computed(() => credits.value.find(row => row.projectId === creditWork.value))
const paired = computed(() => resources.value?.data?.paired.find(row => row.submissionId === selectedId.value))
const missingSources = computed(() => credits.value.filter(link => {
  const profile = profileById(link.builderId)
  return !link.publicSource && profile && (!profile.type || profile.type === 'Person') && workOptions.value.some(work => work.value === link.projectId)
}))
const suggestions = computed(() => resources.value?.data?.suggestions ?? [])

const windowDays = ref(7)
const { data: stats, execute: loadStats, status: statsStatus } = await useFetch('/api/admin/analytics', {
  query: { days: windowDays }, immediate: false, watch: false,
})
const ratio = (a: number, b: number) => b ? `${(100 * a / b).toFixed(1)}% (${a}/${b})` : 'No sample'
const summary = computed(() => stats.value?.data)
const metrics = computed(() => {
  const row = summary.value
  if (!row) return []
  const counts = row.ratios
  return [
    { id: 'works', label: 'Public projects', value: row.projects },
    { id: 'profiles', label: 'Public builders', value: row.builders },
    { id: 'seen', label: 'Valid impressions', value: row.impressions },
    { id: 'coverage', label: 'Current catalog coverage', value: ratio(row.covered, row.projects) },
    ...['project_card_click', 'project_view', 'builder_view', 'outbound_click'].map(id => ({
      id, label: id.replaceAll('_', ' '), value: row.actions[id] ?? 0,
    })),
    { id: 'out', label: 'Discover sessions with outbound clicks', value: ratio(counts.outbound, counts.outboundBase) },
    { id: 'cross', label: 'Cross-project discovery sessions', value: ratio(counts.crossed, counts.crossBase) },
  ]
})
const claimFilters = { ...claimLabels, identity: 'Identity checks' }
const claimFilter = ref<ClaimState | 'identity'>('pending')
const claimPage = ref(1)
const claimQueue = ref<{ claims: AdminClaim[], hasMore: boolean }>()
const claimReview = ref<AdminClaim>()
const claimFeedback = ref('')
const claimNote = ref('')
const reviewer = useApplicant()
let claimLoad = 0
function clearClaimReview() {
  claimLoad++
  claimReview.value = claimQueue.value = undefined
  claimFeedback.value = claimNote.value = ''
}
watch(reviewer, clearClaimReview, { flush: 'sync' })
async function fetchClaims() {
  clearClaimReview()
  const current = claimLoad
  const result = await requestFetch<{ data: { claims: AdminClaim[], hasMore: boolean } }>('/api/admin/claims', {
    query: { status: claimFilter.value, page: claimPage.value }, retry: 0,
  })
  if (current === claimLoad) claimQueue.value = result.data
}
function openClaims(filter = claimFilter.value, nextPage = 1) {
  claimFilter.value = filter
  claimPage.value = nextPage
  return perform(fetchClaims)
}
function reviewClaim(row: AdminClaim) {
  claimFeedback.value = ''
  claimNote.value = row.note ?? ''
  claimReview.value = row
}
function decideClaim(row: AdminClaim, decision: 'approve' | 'reject' | 'request' | 'revoke' | 'verify-person') {
  const description = {
    'verify-person': 'Confirm you verified that the applicant is the person named on this profile',
    approve: 'Grant management access', reject: 'Reject this claim',
    request: 'Request more evidence', revoke: 'Revoke access and cancel pending changes',
  }
  if (!window.confirm(`${description[decision]} for ${row.name} · ${row.userId}?`)) return
  return perform(async () => {
    const current = claimLoad
    await requestFetch('/api/admin/claims', { method: 'POST', retry: 0, body: {
      action: decision, id: row.id, revision: row.revision, confirmed: true,
      feedback: claimFeedback.value.trim(), note: decision === 'revoke' ? undefined : claimNote.value.trim(),
    } })
    if (current !== claimLoad) return
    notice.value = decision === 'approve' && row.needsIdentityCheck
      ? 'Management granted. Review the approved claim separately to verify personal identity.'
      : 'Claim decision saved.'
    await Promise.all([fetchClaims(), reloadResources()])
  })
}

const listings = computed(() => [
  ...works.value.map(w => ({ ...w, kind: 'project', summary: w.tagline, text: w.description, visible: !!w.publishedAt })),
  ...profiles.value.map(p => ({ ...p, kind: 'builder', summary: p.headline, text: p.bio, visible: isVisible(p.id) })),
].map(row => ({ ...row, key: row.kind + ':' + row.id, label: row.kind + ' · ' + row.name + ' /' + row.slug })))
const selectedListing = ref('')
const listing = computed(() => listings.value.find(row => row.key === selectedListing.value))
const listingFor = (request: { kind: string, target: string }) =>
  listings.value.find(entry => entry.id === request.target && entry.kind === request.kind)
const revisionDraft = reactive({ name: '', summary: '', description: '' })
watch(listing, row => Object.assign(revisionDraft, { name: row?.name ?? '', summary: row?.summary ?? '', description: row?.text ?? '' }))
function changePublication(action: string, row: { kind: string, target: string, id: string, operation: string } | null = null) {
  const item = row ? listingFor(row) : listing.value
  if (!item || !window.confirm(`${action} ${row?.operation ?? 'request'} · ${item.label}?`)) return
  return perform(async () => {
    await requestFetch('/api/admin/publication', { method: 'POST', body: {
      kind: item.kind, target: item.id, action, id: row?.id, confirmed: true, ...action === 'edit' && revisionDraft,
    } })
    selectedListing.value = ''
    await Promise.all([reloadResources(), refresh()])
    notice.value = row ? 'Review recorded.' : 'Pending confirmation. Public content is unchanged.'
  })
}

function switchSection(next: Section, identity = false) {
  if (busy.value || !session.close()) return
  if (section.value === 'Claims') clearClaimReview()
  const fromOverview = section.value === 'Overview'
  feedback.value = ''
  section.value = next
  if (next === 'Overview') void reloadOverview()
  if (next === 'Projects') {
    if (fromOverview) selectTab('pending')
    void refresh()
  }
  if (next === 'Builders') {
    if (fromOverview) {
      builderStatus.value = 'pending'
      builderPage.value = 1
    }
    void reloadQueue()
  }
  if (next === 'Claims') void openClaims(identity ? 'identity' : fromOverview ? 'pending' : claimFilter.value)
  if (['Projects', 'Builders', 'Credits', 'Requests', 'Publication'].includes(next)) void reloadResources()
  if (next === 'Analytics') void loadStats()
  notice.value = issue.value = lastWork.value = ''
  builderForm.value = false
}
function editBuilder(row?: Entry) {
  feedback.value = ''
  editing.value = row ?? null
  profile.value = row ? { ...row.profile } : emptyProfile()
  source.value = row?.sourceUrl ?? ''
  proof.value = row?.evidence ?? ''
  chosenWork.value = row?.projectId ?? ''
  existingBuilderId.value = builderNote.value = issue.value = ''
  builderForm.value = true
  nextTick(() => document.getElementById('builder-review')?.scrollIntoView({ block: 'start' }))
}
function openCredit(projectId?: string | null, builderId?: string | null, evidence?: string | null) {
  switchSection('Credits')
  publicSource.value = ''
  creditWork.value = projectId ?? ''
  creditBuilder.value = builderId ?? ''
  proofText.value = evidence ?? ''
}
async function perform(write: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  issue.value = notice.value = ''
  try {
    await write()
  } catch (error) {
    issue.value = formErrorCopy[readErrorCode(error)] ?? 'Could not save. Check the details and try again.'
  } finally {
    busy.value = false
  }
}
function addProject() {
  return perform(async () => {
    const result = await requestFetch('/api/admin/submissions', { method: 'POST', body: { projectUrl: newUrl.value } })
    if (!result.success) throw result
    newUrl.value = ''
    selectTab('pending')
    await refresh()
    await openReview(result.data.id)
  })
}
function saveBuilder(decision: 'approve' | 'reject' | 'submit') {
  return perform(async () => {
    if (decision === 'submit') {
      await requestFetch('/api/admin/builder-submissions', { method: 'POST', body: {
        profile: profile.value, sourceUrl: source.value, evidence: proof.value, projectId: chosenWork.value || null,
      } })
      builderStatus.value = 'pending'
      builderPage.value = 1
      notice.value = 'Builder submitted for review.'
    } else if (editing.value) {
      await requestFetch(`/api/admin/builder-submissions/${editing.value.id}`, { method: 'POST', body: {
        action: decision, revision: editing.value.revision, profile: profile.value, existingBuilderId: existingBuilderId.value || null, feedback: feedback.value, reviewNote: builderNote.value,
      } })
      builderStatus.value = decision === 'approve' ? 'approved' : 'rejected'
      builderPage.value = 1
      notice.value = decision === 'approve' ? 'Approved. Verify the credit separately. Personal profiles require the creator’s consent.' : 'Builder rejected.'
    }
    builderForm.value = false
    await Promise.all([reloadQueue(), reloadResources()])
  })
}
function saveCredit(decision: 'verify' | 'unlink') {
  return perform(async () => {
    const builderId = decision === 'unlink' ? currentCredit.value?.builderId : creditBuilder.value
    await requestFetch('/api/admin/attributions', { method: 'POST', body: {
      action: decision, projectId: creditWork.value, builderId, evidence: proofText.value, publicSource: decision === 'verify' ? publicSource.value.trim() : undefined,
    } })
    notice.value = decision === 'verify' ? 'Credit verified. Personal profiles require separate consent.' : 'Credit removed.'
    publicSource.value = proofText.value = ''
    await Promise.all([reloadResources(), refresh()])
  })
}

onMounted(async () => {
  const { project, builder } = route.query
  if (typeof project === 'string' && /^[a-f0-9-]{36}$/.test(project)) await openReview(project)
  if (typeof builder !== 'string' || !/^[a-f0-9-]{36}$/.test(builder)) return
  switchSection('Builders')
  await perform(async () => {
    const response = await requestFetch<{ data: Entry }>(`/api/admin/builder-submissions/${builder}`)
    const row = response.data
    builderStatus.value = row.status
    if (row.status === 'pending') editBuilder(row)
    else notice.value = `${row.profile.name} · ${row.status}`
  })
})
</script>

<template>
  <section class="flex w-full min-w-0 flex-col gap-6 pt-4 pb-8">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight text-catalog-foreground">Project Management</h1>
      <div v-if="section === 'Overview'" class="flex flex-wrap items-center gap-3">
        <span v-if="snapshot && overviewStatus === 'success'" class="text-xs text-muted">
          Updated {{ overviewTime.format(new Date(snapshot.asOf)) }} · UTC+8
        </span>
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="overviewStatus === 'pending'" @click="reloadOverview()">Refresh</UButton>
      </div>
    </header>

    <nav aria-label="Review content" class="flex flex-wrap gap-2">
      <UButton v-for="item in sections" :key="item" :variant="section === item ? 'solid' : 'outline'" color="neutral" :aria-pressed="section === item" :disabled="busy || !!action" @click="switchSection(item)">{{ item }}</UButton>
    </nav>
    <p v-if="issue || (section !== 'Overview' && resourceError) || (section === 'Builders' && queueError)" role="alert" class="text-sm text-error">{{ issue || 'Review data unavailable. Reload before continuing.' }}</p>
    <p v-if="notice" role="status" class="text-sm">
      {{ notice }}
      <NuxtLink v-if="section === 'Projects' && workById(lastWork)" class="underline" :to="`/product/${workById(lastWork)?.slug}`">View project</NuxtLink>
    </p>

    <UiAsyncState
      v-if="section === 'Overview'"
      :status="overviewStatus === 'error' ? 'error' : overviewStatus === 'success' && snapshot ? 'ready' : 'loading'"
      loading-label="Loading overview…" error-title="Overview unavailable" retry-label="Try again" @retry="reloadOverview()"
    >
      <div class="space-y-6">
        <UiMetricGrid label="Public catalog and traffic" :items="overviewMetrics" />
        <section aria-labelledby="review-heading" class="overflow-hidden rounded-xl border border-catalog-border bg-catalog-card">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-catalog-border px-5 py-4">
            <h2 id="review-heading" class="text-lg font-semibold">Review queue</h2>
            <span role="status" class="inline-flex items-center gap-2 text-sm font-medium text-catalog-primary">
              <UIcon v-if="!reviewTotal" name="i-lucide-circle-check" class="size-4" />
              {{ reviewTotal ? number.format(reviewTotal) + ' pending' : 'All caught up' }}
            </span>
          </div>
          <ul class="divide-y divide-catalog-border">
            <li v-for="item in queues" :key="item.label">
              <button
                type="button" class="flex w-full items-center gap-3 px-5 py-3 text-left text-sm transition-colors hover:bg-catalog-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                @click="switchSection(item.section, item.identity)"
              >
                <UIcon :name="item.icon" class="size-4 shrink-0" :class="item.count ? 'text-catalog-primary' : 'text-muted'" />
                <span class="min-w-0 flex-1 font-medium">{{ item.label }}</span>
                <span class="min-w-7 rounded-md px-2 py-1 text-center font-semibold tabular-nums" :class="item.count ? 'bg-catalog-primary text-catalog-primary-foreground' : 'text-muted'">
                  {{ number.format(item.count) }}
                </span>
                <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
              </button>
            </li>
          </ul>
        </section>
      </div>
    </UiAsyncState>

    <template v-else-if="section === 'Claims'">
      <div>
        <h2 class="text-xl font-semibold">Management claims</h2>
        <p class="mt-1 text-sm text-catalog-muted-foreground">Verify the applicant’s authority over this listing. A credit, matching name or email alone is insufficient.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UButton v-for="(label, filter) in claimFilters" :key="filter" :disabled="busy" :variant="filter === claimFilter ? 'solid' : 'outline'" color="neutral" @click="openClaims(filter)">{{ label }}</UButton>
        <UButton variant="ghost" :disabled="busy" @click="openClaims(claimFilter, claimPage)">Refresh</UButton>
      </div>
      <p v-if="!claimQueue && busy" role="status">Loading claims…</p>
      <p v-if="claimQueue && !claimQueue.claims.length">No claims on this page.</p>
      <UCard v-for="row in claimQueue?.claims" :key="row.id" class="text-sm wrap-anywhere">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="font-semibold">{{ row.name }} · {{ row.kind }} · /{{ row.slug }}</h3>
            <p v-if="row.status === 'approved' && row.needsIdentityCheck" class="text-sm text-warning">Personal identity not verified</p>
            <p class="text-catalog-muted-foreground">Applicant {{ row.userId }} · {{ new Date(row.created * 1000).toLocaleDateString('en') }}</p>
          </div>
          <UButton :disabled="busy" color="neutral" variant="outline" @click="reviewClaim(row)">Review</UButton>
        </div>
        <div v-if="claimReview?.id === row.id" class="mt-4 grid gap-3 border-t border-catalog-border pt-4">
          <p v-if="row.occupied && row.status === 'pending'" class="text-warning">Already managed. Review the current grant under Approved before transferring access.</p>
          <a v-if="row.sourceUrl && row.sourceUrl.startsWith('https://') && isContactSourceUrl(row.sourceUrl)" :href="row.sourceUrl" target="_blank" rel="noopener noreferrer" class="text-catalog-primary underline">{{ row.sourceUrl }}</a>
          <p class="whitespace-pre-wrap">{{ row.evidence || 'No evidence available.' }}</p>
          <p v-if="row.feedback" class="whitespace-pre-wrap">Previous feedback · {{ row.feedback }}</p>
          <p v-if="row.note" class="whitespace-pre-wrap">Internal note · {{ row.note }}</p>
          <template v-if="row.status === 'pending' || row.status === 'needs_info' || row.status === 'approved'">
            <UFormField label="Feedback for the applicant">
              <UTextarea v-model="claimFeedback" maxlength="2000" :disabled="busy" class="w-full" />
            </UFormField>
            <UFormField v-if="row.status !== 'approved'" label="Internal review note">
              <UTextarea v-model="claimNote" maxlength="2000" :disabled="busy" class="w-full" />
            </UFormField>
            <div class="flex flex-wrap gap-2">
              <UButton v-if="row.status === 'approved' && row.needsIdentityCheck" :disabled="busy" @click="decideClaim(row, 'verify-person')">Verify personal identity</UButton>
              <UButton v-if="row.status === 'approved'" color="error" :disabled="busy" @click="decideClaim(row, 'revoke')">Revoke access</UButton>
              <template v-else>
                <template v-if="row.status === 'pending'">
                  <UButton :disabled="busy || row.occupied" @click="decideClaim(row, 'approve')">Approve claim</UButton>
                  <UButton :disabled="busy || !claimFeedback.trim()" color="neutral" variant="outline" @click="decideClaim(row, 'request')">Request more evidence</UButton>
                </template>
                <UButton :disabled="busy" color="error" variant="outline" @click="decideClaim(row, 'reject')">Reject claim</UButton>
              </template>
            </div>
          </template>
        </div>
      </UCard>
      <div class="flex items-center gap-3">
        <UButton color="neutral" variant="outline" :disabled="busy || claimPage === 1" @click="openClaims(claimFilter, claimPage - 1)">Previous</UButton>
        <span class="text-sm">Page {{ claimPage }}</span>
        <UButton color="neutral" variant="outline" :disabled="busy || !claimQueue?.hasMore" @click="openClaims(claimFilter, claimPage + 1)">Next</UButton>
      </div>
    </template>
    <template v-else-if="section === 'Analytics'">
      <div class="flex flex-wrap items-center gap-3">
        <UButton v-for="days in [7, 30]" :key="days" :variant="days === windowDays ? 'solid' : 'outline'" @click="windowDays = days; loadStats()">{{ days }} days</UButton>
        <UButton variant="ghost" @click="loadStats()">Refresh</UButton>
      </div>
      <UiMetricGrid label="Activity" :items="metrics" :status="statsStatus === 'pending' ? 'loading' : statsStatus === 'error' ? 'error' : 'ready'" />
      <template v-if="summary && statsStatus === 'success'">
        <p class="text-sm">Since {{ summary.since }} UTC. Coverage uses today's public catalog. Full eligibility history is unavailable. Ratios count distinct consenting sessions.</p>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm whitespace-nowrap">
            <thead><tr><th v-for="label in ['Queue', 'Received', 'Approved', 'Rejected', 'Pending now']" :key="label" class="p-2">{{ label }}</th></tr></thead>
            <tbody>
              <tr v-for="(reviewTotals, label) in { 'Projects & credits': summary.projectReviews, Builders: summary.builderReviews }" :key="label">
                <th class="p-2">{{ label }}</th>
                <td v-for="key in (['received', 'approved', 'rejected', 'pending'] as const)" :key="key" class="p-2">{{ reviewTotals?.[key] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h2 class="font-bold">New projects · first impression</h2>
        <p v-if="!summary.first.length">No sample</p>
        <p v-for="row in summary.first" :key="row.slug" class="text-sm wrap-anywhere">{{ row.name }} · /{{ row.slug }} · {{ row.seconds === null ? 'Not observed' : row.seconds + ' s' }}</p>
      </template>
    </template>
    <template v-else-if="section === 'Publication'">
      <UCard>
        <div class="grid gap-4">
          <USelectMenu v-model="selectedListing" :items="listings.map(({ key, label }) => ({ key, label }))" value-key="key" placeholder="Choose a project or builder" aria-label="Listing" class="w-full" />
          <template v-if="listing">
            <p class="text-sm wrap-anywhere">{{ listing.label }} · {{ listing.visible ? 'Public' : 'Not public' }}</p>
            <template v-if="listing.visible">
              <UFormField label="Name"><UInput v-model="revisionDraft.name" maxlength="80" class="w-full" /></UFormField>
              <UFormField label="Tagline or headline"><UInput v-model="revisionDraft.summary" maxlength="140" class="w-full" /></UFormField>
              <UFormField label="Description or bio"><UTextarea v-model="revisionDraft.description" maxlength="2000" class="w-full" /></UFormField>
              <div class="flex flex-wrap gap-2">
                <UButton :disabled="busy" @click="changePublication('edit')">Submit edit for review</UButton>
                <UButton :disabled="busy" color="error" variant="outline" @click="changePublication('withdraw')">Request unpublish</UButton>
              </div>
            </template>
            <div v-else>
              <p v-if="listing.kind === 'builder' && !profileById(listing.id)?.publicationAllowed" class="mb-3 text-sm">The verified creator must consent to publication from My listings.</p>
              <p v-else class="mb-3 text-sm">Only previously withdrawn listings can be restored. Builders need a verified public project.</p>
              <UButton :disabled="busy || (listing.kind === 'builder' && !profileById(listing.id)?.publicationAllowed)" @click="changePublication('restore')">Request republication</UButton>
            </div>
          </template>
        </div>
      </UCard>
      <h2 class="font-bold">Pending publication changes</h2>
      <p v-if="!resources?.data?.changes.length">No pending changes.</p>
      <UCard v-for="row in resources?.data?.changes" :key="row.id" class="text-sm wrap-anywhere">
        <strong>{{ row.operation }} · {{ listingFor(row)?.label || row.target }}</strong>
        <p class="mt-1 text-catalog-muted-foreground">{{ row.claimId ? 'Listing manager' : 'Administrator' }} · {{ row.author }}</p>
        <div v-if="row.patch" class="mt-3 grid gap-4 whitespace-pre-line sm:grid-cols-2">
          <div>
            <h3 class="font-semibold">Current</h3>
            <p>{{ listingFor(row)?.name }}</p>
            <p>{{ listingFor(row)?.summary || 'No summary' }}</p>
            <p>{{ listingFor(row)?.text || 'No description' }}</p>
          </div>
          <div>
            <h3 class="font-semibold">Proposed</h3>
            <p>{{ row.patch.name }}</p>
            <p>{{ row.patch.summary || 'No summary' }}</p>
            <p>{{ row.patch.description || 'No description' }}</p>
          </div>
        </div>
        <div class="mt-4 flex gap-2">
          <UButton :disabled="busy" @click="changePublication('approve', row)">Approve {{ row.operation }}</UButton>
          <UButton :disabled="busy" variant="outline" @click="changePublication('reject', row)">Reject</UButton>
        </div>
      </UCard>
    </template>
    <template v-else-if="section === 'Requests'">
      <p>Check identity and authority before approving a removal. Approval immediately removes the selected item. Apply corrections separately before marking them handled.</p>
      <UCard v-for="review in resources?.data?.privacy" :key="review.id" class="text-sm wrap-anywhere">
        <h2 class="font-semibold">Check profile sources · {{ profileById(review.builderId)?.name }}</h2>
        <p>{{ review.builderId }} · Verify personal details against independent public sources. Resolve any privacy concerns before closing this review.</p>
        <UButton class="mt-3" :disabled="busy" @click="finishPrivacyReview(review.id)">Mark profile reviewed</UButton>
      </UCard>
      <p v-if="!requests.length">No correction or removal requests.</p>
      <UCard v-for="item in requests" :key="item.id" class="text-sm wrap-anywhere">
        <h2 class="font-semibold capitalize">{{ item.kind }} · {{ item.targetType }} · {{ item.decision }}</h2>
        <p>{{ item.targetId }} · {{ item.targetType === 'credit' ? creditLabel(item.targetId) : item.targetType === 'project' ? workById(item.targetId)?.name : profileById(item.targetId)?.name }}</p>
        <p>Submitted {{ formatWhen(item.createdAt) }}<span v-if="item.decidedAt"> · Decided {{ formatWhen(new Date(item.decidedAt * 1000).toISOString()) }}</span></p>
        <p v-if="item.detached">Account removed · Admin review only</p>
        <p>{{ item.reason }}</p>
        <p>{{ item.sourceUrl }}</p>
        <div v-if="item.decision === 'pending'" class="mt-3 space-y-3">
          <UFormField v-if="!item.detached" label="Applicant-visible decision"><UTextarea v-model="decisions[item.id]" maxlength="2000" class="w-full" /></UFormField>
          <UButton :disabled="busy || (!item.detached && !decisions[item.id]?.trim())" @click="resolveRequest(item)">{{ item.kind === 'removal' ? 'Approve removal' : 'Mark handled' }}</UButton>
          <UButton variant="outline" :disabled="busy || (!item.detached && !decisions[item.id]?.trim())" @click="feedback = item.detached ? 'Reviewed' : decisions[item.id] || ''; followUp(item.id, 'decline')">Decline</UButton>
        </div>
      </UCard>
    </template>
    <template v-else-if="section === 'Builders'">
      <div class="flex flex-wrap gap-2">
        <UButton v-for="item in submissionStatuses" :key="item" color="neutral" :variant="builderStatus === item ? 'soft' : 'ghost'" class="capitalize" :disabled="busy" @click="builderStatus = item; builderPage = 1; builderForm = false">{{ item }}</UButton>
        <UButton class="ml-auto" :disabled="busy" @click="editBuilder()">Add builder</UButton>
      </div>
      <UCard v-if="builderForm" id="builder-review" class="scroll-mt-20">
        <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveBuilder(editing ? 'approve' : 'submit')">
          <h2 class="text-lg font-semibold sm:col-span-2">{{ editing ? 'Review builder' : 'Add builder' }}</h2>
          <div v-if="editing" class="space-y-2 text-sm break-words sm:col-span-2">
            <p>Source · <a :href="source" target="_blank" rel="noopener noreferrer" class="underline">{{ source }}</a></p>
            <p>Project · {{ workById(chosenWork)?.name || editing.projectUrl || 'None supplied' }}</p>
            <p>Credit evidence · {{ proof || 'None supplied' }}</p>
            <UFormField label="Use an existing builder" help="Leave blank to create a private profile. Selecting a match preserves its current details.">
              <USelectMenu v-model="existingBuilderId" value-key="value" :items="profileOptions" placeholder="Search by name or slug" class="w-full" />
            </UFormField>
            <UButton v-if="existingBuilderId" variant="link" @click="existingBuilderId = ''">Clear selection</UButton>
          </div>
          <p v-if="builderMatches.length" class="text-sm break-words text-warning sm:col-span-2">Possible matches · {{ builderMatches.map(row => '@' + row.slug).join(', ') }}. Check the source before choosing a profile.</p>
          <fieldset :disabled="!!existingBuilderId || busy" class="grid min-w-0 gap-4 sm:col-span-2 sm:grid-cols-2">
            <UFormField label="Display name" required><UInput v-model="profile.name" required :maxlength="80" class="w-full" /></UFormField>
            <UFormField label="Builder slug" required><UInput v-model="profile.slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" :maxlength="80" class="w-full" /></UFormField>
            <UFormField label="Builder type" required><USelect :model-value="profile.type ?? undefined" :items="[...builderTypes]" class="w-full" @update:model-value="profile.type = $event" /></UFormField>
            <UFormField v-for="[key, label] in profileFields" :key="key" :label="label">
              <UInput :model-value="profile[key] ?? undefined" :type="key === 'headline' ? 'text' : 'url'" :maxlength="key === 'headline' ? 140 : 2000" class="w-full" @update:model-value="profile[key] = $event" />
            </UFormField>
            <UFormField label="Bio" class="sm:col-span-2"><UTextarea :model-value="profile.bio ?? undefined" :maxlength="2000" class="w-full" @update:model-value="profile.bio = $event" /></UFormField>
          </fieldset>
          <template v-if="!editing">
            <UFormField label="Source URL" required><UInput v-model="source" required type="url" :maxlength="2000" class="w-full" /></UFormField>
            <UFormField label="Published project">
              <USelectMenu v-model="chosenWork" value-key="value" :items="workOptions" placeholder="Choose a project later" class="w-full" />
              <UButton v-if="chosenWork" variant="link" @click="chosenWork = ''">Clear selection</UButton>
            </UFormField>
            <UFormField label="Credit evidence" :required="!!chosenWork" class="sm:col-span-2"><UTextarea v-model="proof" :required="!!chosenWork" :maxlength="2000" class="w-full" /></UFormField>
          </template>
          <UFormField v-else label="Private review note" class="sm:col-span-2"><UTextarea v-model="builderNote" :maxlength="2000" class="w-full" /></UFormField>
          <div v-if="editing && webInfo(editing.id)" class="space-y-2 text-sm wrap-anywhere sm:col-span-2">
            <p>{{ origin(editing.id) }}</p>
            <p v-if="editing.followUp?.feedback">Previous request · {{ editing.followUp.feedback }}</p>
            <p v-if="editing.followUp?.reply">Applicant reply · {{ editing.followUp.reply }}</p>
            <UFormField label="Applicant-visible feedback"><UTextarea v-model="feedback" maxlength="2000" class="w-full" /></UFormField>
            <UButton type="button" :disabled="busy || !feedback.trim()" variant="outline" @click="followUp(editing.id, 'request', editing.revision)">Request more information</UButton>
          </div>
          <div class="flex flex-wrap gap-2 sm:col-span-2">
            <UButton type="submit" :disabled="busy || (!!editing?.followUp?.feedback && !editing.followUp.reply)">{{ editing ? 'Approve builder' : 'Submit for review' }}</UButton>
            <UButton v-if="editing" color="error" variant="outline" :disabled="busy" @click="saveBuilder('reject')">Reject builder</UButton>
            <UButton variant="ghost" color="neutral" :disabled="busy" @click="builderForm = false">Cancel</UButton>
          </div>
        </form>
      </UCard>
      <ul class="divide-y divide-catalog-border rounded-xl border border-catalog-border">
        <li v-if="!queue?.data?.items.length" class="p-4 text-sm">No {{ builderStatus }} builder submissions.</li>
        <li v-for="row in queue?.data?.items" :key="row.id" class="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div class="min-w-0 space-y-1 break-words">
            <strong>{{ row.profile.name || 'Archived submission' }} · @{{ row.slug }}</strong>
            <p class="text-xs wrap-anywhere">{{ origin(row.id) }}</p>
            <p class="text-catalog-muted-foreground">{{ row.followUp?.withdrawn ? 'Withdrawn' : row.status }} · {{ formatWhen(row.submittedAt) }} · {{ row.sourceUrl }}</p>
            <p v-if="row.projectId || row.projectUrl">{{ workById(row.projectId)?.name || row.projectUrl }} · {{ row.evidence }}</p>
            <p v-if="row.reviewedAt">{{ row.reviewedBy }} · {{ formatWhen(row.reviewedAt) }} · {{ row.reviewNote }}</p>
            <p v-if="row.builderId">Approved as @{{ profileById(row.builderId)?.slug }} · {{ isVisible(row.builderId) ? 'Public' : 'Private' }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UButton v-if="row.status === 'pending'" :disabled="busy" @click="editBuilder(row)">Review</UButton>
            <template v-if="row.builderId">
              <UButton v-if="isVisible(row.builderId)" variant="link" :to="`/builder/${profileById(row.builderId)?.slug}`">View builder</UButton>
              <UButton color="neutral" variant="outline" @click="openCredit(row.projectId, row.builderId, row.evidence)">Review credit</UButton>
            </template>
          </div>
        </li>
      </ul>
      <div class="flex gap-3">
        <UButton v-if="builderPage > 1" variant="ghost" @click="builderPage--">Previous</UButton>
        <UButton v-if="queue?.data?.hasMore" variant="ghost" @click="builderPage++">Next</UButton>
      </div>
    </template>

    <template v-else-if="section === 'Credits'">
      <UCard>
        <form class="grid min-w-0 gap-4 sm:grid-cols-2" @submit.prevent="saveCredit('verify')">
          <h2 class="font-semibold sm:col-span-2">Verify a project credit</h2>
          <UFormField label="Published project" required>
            <USelectMenu v-model="creditWork" :items="workOptions" value-key="value" placeholder="Choose project" class="w-full" :disabled="busy" @update:model-value="proofText = ''" />
          </UFormField>
          <UFormField label="Reviewed builder" required>
            <USelectMenu v-model="creditBuilder" :items="profileOptions" value-key="value" placeholder="Choose builder" class="w-full" :disabled="busy" @update:model-value="proofText = ''" />
          </UFormField>
          <div v-if="currentCredit" class="space-y-2 text-sm break-words sm:col-span-2">
            <p>Verified · @{{ profileById(currentCredit.builderId)?.slug }} · {{ currentCredit.evidence }}</p>
            <UButton variant="outline" color="error" :disabled="busy" @click="saveCredit('unlink')">Remove current credit</UButton>
          </div>
          <UFormField label="Public credit source" required help="Verify the selected name against this public HTTPS page. Both the name and this link will be displayed." class="sm:col-span-2">
            <UInput v-model="publicSource" type="url" pattern="https://.+" maxlength="2000" required class="w-full" />
          </UFormField>
          <UFormField label="Private verification notes" required help="Personal profiles stay hidden until the verified creator opts in." class="sm:col-span-2">
            <UTextarea v-model="proofText" required :maxlength="2000" class="w-full" />
          </UFormField>
          <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
            <UButton type="submit" :disabled="busy || !creditWork || !creditBuilder || !proofText.trim() || !publicSource.startsWith('https://') || !isContactSourceUrl(publicSource) || (!!currentCredit && currentCredit.builderId !== creditBuilder)">Verify credit</UButton>
            <NuxtLink v-if="workById(creditWork)" class="text-sm underline" :to="`/product/${workById(creditWork)?.slug}`">View project</NuxtLink>
            <NuxtLink v-if="isVisible(creditBuilder)" class="text-sm underline" :to="`/builder/${profileById(creditBuilder)?.slug}`">View builder</NuxtLink>
          </div>
        </form>
      </UCard>
      <h2 v-if="missingSources.length" class="font-semibold">Personal credits awaiting a public source</h2>
      <div v-for="link in missingSources" :key="link.projectId" class="flex flex-wrap items-center gap-3 text-sm">
        <span>{{ profileById(link.builderId)?.name }} · {{ workById(link.projectId)?.name }}</span>
        <UButton variant="outline" :disabled="busy" @click="openCredit(link.projectId, link.builderId, link.evidence)">Review source</UButton>
      </div>
      <h2 v-if="suggestions.length" class="font-semibold">Suggested credits from approved projects</h2>
      <div v-for="row in suggestions" :key="row.submissionId" class="text-sm break-words">
        <p>{{ row.source }} · @{{ profileById(row.builderId)?.slug }} · {{ row.evidence }}</p>
        <UButton variant="link" :disabled="busy" @click="openCredit(row.projectId, row.builderId, row.evidence)">Review credit</UButton>
      </div>
    </template>
    <template v-else>
      <form class="flex flex-wrap gap-2" @submit.prevent="addProject">
        <UInput v-model="newUrl" aria-label="New project URL" type="url" placeholder="https://example.com" required class="min-w-0 flex-1" />
        <UButton type="submit" :disabled="busy || !!action">Add project</UButton>
      </form>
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
          :class="tab === item.id ? 'bg-catalog-muted font-semibold text-catalog-foreground' : 'text-catalog-muted-foreground hover:bg-catalog-muted'"
          :aria-selected="tab === item.id"
          :disabled="action !== ''"
          @click="selectTab(item.id)"
        >
          {{ item.label }}
          <span class="ml-1 text-catalog-muted-foreground">{{ item.count }}</span>
        </button>
      </div>

      <p v-if="status === 'pending'" role="status" class="text-sm text-catalog-muted-foreground">Loading projects…</p>
      <p v-else-if="status === 'error'" role="alert" class="text-sm text-error">The review list could not be loaded.</p>

      <div v-else class="overflow-hidden rounded-[20px] border border-catalog-border bg-catalog-card">
        <div v-if="listTotal === 0" class="px-6 py-10 text-center">
          <p class="text-lg font-semibold text-catalog-foreground">Nothing in this tab</p>
          <p class="mt-1 text-sm text-catalog-muted-foreground">New records will show up here.</p>
        </div>
        <ul v-else-if="tab === 'pending'" class="divide-y divide-catalog-border">
          <li v-for="row in pendingRows" :key="row.id" class="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <p v-if="row.name" class="mb-1 text-sm font-semibold text-catalog-foreground">{{ row.name }}</p>
              <a class="block truncate text-sm font-semibold text-catalog-foreground underline-offset-2 hover:underline" :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a>
              <p v-if="row.tagline" class="mt-1 text-sm text-catalog-muted-foreground">{{ row.tagline }}</p>
              <p class="mt-1 text-xs text-catalog-muted-foreground">Submitted {{ formatWhen(row.submittedAt) }} · {{ origin(row.id) }}</p>
            </div>
            <button type="button" class="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-catalog-primary px-4 text-sm font-semibold text-catalog-primary-foreground disabled:opacity-60" :disabled="action !== ''" @click="openReview(row.id)">
              Review
            </button>
          </li>
        </ul>
        <ul v-else-if="tab === 'rejected'" class="divide-y divide-catalog-border">
          <li v-for="row in rejectedRows" :key="row.id" class="px-4 py-4">
            <a class="block truncate text-sm font-semibold text-catalog-foreground underline-offset-2 hover:underline" :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a>
            <p v-if="row.followUp?.withdrawn">Withdrawn</p>
            <p v-if="row.reviewNote" class="text-sm break-words">{{ row.reviewNote }}</p>
            <p class="mt-1 text-xs text-catalog-muted-foreground">Submitted {{ formatWhen(row.submittedAt) }} · Reviewed {{ formatWhen(row.reviewedAt) }} · Rejected</p>
          </li>
        </ul>
        <ul v-else class="divide-y divide-catalog-border">
          <li v-for="project in publishedRows" :key="project.id" class="px-4 py-4">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <NuxtLink class="text-sm font-semibold underline" :to="`/product/${project.slug}`">{{ project.name }}</NuxtLink>
              <span class="text-xs text-catalog-muted-foreground">{{ project.category }} · {{ project.stage }}</span>
            </div>
            <p class="mt-1 truncate text-xs text-catalog-muted-foreground">/{{ project.slug }} · {{ project.websiteUrl }}</p>
            <p v-if="project.tagline" class="mt-1 text-sm text-catalog-muted-foreground">{{ project.tagline }}</p>
          </li>
        </ul>
      </div>

      <div v-if="pageCount > 1" class="flex items-center justify-between gap-3 text-sm">
        <button type="button" class="rounded-lg px-3 py-2 text-catalog-muted-foreground disabled:opacity-40" :disabled="page <= 1" @click="page -= 1">Previous</button>
        <span class="text-catalog-muted-foreground">Page {{ page }} of {{ pageCount }}</span>
        <button type="button" class="rounded-lg px-3 py-2 text-catalog-muted-foreground disabled:opacity-40" :disabled="page >= pageCount" @click="page += 1">Next</button>
      </div>

      <section v-if="selectedId" id="project-review" class="scroll-mt-20 rounded-[20px] border border-catalog-border bg-catalog-card p-4 sm:p-6" aria-label="Review submission">
        <div class="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 class="text-lg font-semibold text-catalog-foreground">Review submission</h2>
            <p v-if="detail" class="mt-1 break-all text-sm text-catalog-muted-foreground">{{ detail.url }}</p>
          </div>
          <button type="button" class="text-sm text-catalog-muted-foreground disabled:opacity-60" :disabled="action !== ''" @click="closeReview">Close</button>
        </div>
        <p v-if="detailError" role="alert" class="text-sm text-error">{{ detailError }}</p>
        <dl v-if="detail" class="mb-4 grid grid-cols-1 gap-2 text-xs text-catalog-muted-foreground sm:grid-cols-2">
          <div><dt>Submission ID</dt><dd class="break-all">{{ detail.id }}</dd></div>
          <div><dt>Status</dt><dd>{{ detail.status }}</dd></div>
          <div><dt>Submitted</dt><dd>{{ formatWhen(detail.submittedAt) }}</dd></div>
          <div><dt>Reviewed</dt><dd>{{ formatWhen(detail.reviewedAt) }}</dd></div>
          <div><dt>Reviewed by</dt><dd>{{ detail.reviewedBy || '—' }}</dd></div>
        </dl>
        <form v-if="detail && detail.status === 'pending' && !detailError" class="grid grid-cols-1 gap-4 md:grid-cols-2" @submit.prevent="approve">
          <p v-if="detail.sourceUrl" class="text-sm break-words md:col-span-2">Source · {{ detail.sourceUrl }}</p>
          <fieldset v-if="detail.contactCandidate" :disabled="!!action" class="grid min-w-0 gap-3 rounded-lg border border-catalog-border p-4 md:col-span-2 md:grid-cols-2">
            <legend class="px-1 text-sm font-medium">Public business contact · private review</legend>
            <UFormField label="Candidate email">
              <UInput v-model="officialEmail" inputmode="email" autocomplete="off" :maxlength="254" class="w-full" />
            </UFormField>
            <UFormField label="Official source">
              <UInput v-model="contactSource" inputmode="url" autocomplete="off" :maxlength="2000" class="w-full" />
            </UFormField>
            <a v-if="isContactSourceUrl(contactSource)" :href="contactSource" target="_blank" rel="noopener noreferrer" class="text-sm underline md:col-span-2">Check source page</a>
            <UCheckbox
              v-model="contactVerified" :disabled="!validContact" class="md:col-span-2"
              label="I verified this public business address on the project's official source."
              description="Invite this contact to confirm if nobody has confirmed yet. Only the recipient can authorize a publication notice. Leave unchecked to skip this contact." />
          </fieldset>
          <p v-if="detail.builderReceiptId" class="text-sm break-words md:col-span-2">Suggested author · <a class="underline" :href="`/admin/projects?builder=${detail.builderReceiptId}`">Review builder</a> · {{ detail.evidence }}</p>
          <p v-if="paired" class="text-sm break-words md:col-span-2">Separate builder submission · {{ paired.name }} ({{ paired.status }}) · {{ paired.source }} · {{ paired.evidence }}</p>
          <p v-if="detail.suggestedBuilderId" class="text-sm break-words md:col-span-2">Suggested builder · @{{ profileById(detail.suggestedBuilderId)?.slug }} · {{ detail.evidence }}</p>
          <p v-if="workMatches.length" class="text-sm break-words text-warning md:col-span-2">Possible matches · {{ workMatches.map(row => row.name + ' /' + row.slug).join(', ') }}</p>
          <UFormField label="Use an existing project" help="Choose an existing listing for alternate URLs. Leave blank to publish a new project." class="md:col-span-2">
            <USelectMenu v-model="existingProjectId" :disabled="!!detail.projectId" :items="workOptions" value-key="value" placeholder="Search by name or slug" class="w-full" />
            <UButton v-if="existingProjectId && !detail.projectId" variant="link" @click="existingProjectId = ''">Clear selection</UButton>
          </UFormField>
          <fieldset :disabled="!!existingProjectId || !!action" class="grid min-w-0 gap-4 md:col-span-2 md:grid-cols-2">
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Name
              <input v-model="name" required maxlength="80" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Slug
              <input v-model="slug" required maxlength="80" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3" @input="slugEdited = true">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground md:col-span-2">
              Website URL
              <input v-model="websiteUrl" required type="url" maxlength="2000" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground md:col-span-2">
              Tagline
              <input v-model="tagline" maxlength="140" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground md:col-span-2">
              Description
              <textarea v-model="description" maxlength="2000" rows="4" class="rounded-lg border border-catalog-border bg-catalog-card px-3 py-2" />
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Logo URL
              <input v-model="logoUrl" type="url" maxlength="2000" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Preview Image URL
              <input v-model="previewImageUrl" type="url" maxlength="2000" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Category
              <select v-model="category" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
                <option v-for="item in projectCategories" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Kind
              <select v-model="kind" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
                <option value="">Not set</option>
                <option v-for="item in projectKinds" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
            <label class="flex flex-col gap-1 text-sm text-catalog-foreground">
              Stage
              <select v-model="stage" class="h-11 rounded-lg border border-catalog-border bg-catalog-card px-3">
                <option v-for="item in projectStages" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
            <label class="flex items-center gap-2 self-end text-sm text-catalog-foreground">
              <input v-model="isOpenSource" type="checkbox" class="h-4 w-4">
              Is Open Source
            </label>
          </fieldset>
          <div v-if="detail && webInfo(detail.id)" class="space-y-2 text-sm wrap-anywhere sm:col-span-2">
            <p>{{ origin(detail.id) }}</p>
            <p v-if="detail.followUp?.feedback">Previous request · {{ detail.followUp.feedback }}</p>
            <p v-if="detail.followUp?.reply">Applicant reply · {{ detail.followUp.reply }}</p>
            <UFormField label="Applicant-visible feedback"><UTextarea v-model="feedback" maxlength="2000" class="w-full" /></UFormField>
            <UButton type="button" :disabled="busy || !feedback.trim()" variant="outline" @click="followUp(detail.id, 'request', detail.revision)">Request more information</UButton>
          </div>
          <UFormField label="Private review note" class="md:col-span-2"><UTextarea v-model="reviewNote" :maxlength="2000" class="w-full" /></UFormField>
          <p v-if="formError" role="alert" class="text-sm text-error md:col-span-2">{{ formError }}</p>
          <div class="flex flex-wrap gap-2 md:col-span-2">
            <button type="submit" class="inline-flex h-11 items-center justify-center rounded-lg bg-catalog-primary px-4 text-sm font-semibold text-catalog-primary-foreground disabled:opacity-60" :disabled="action !== '' || (!!detail.followUp?.feedback && !detail.followUp.reply)">
              {{ action === 'approve' ? 'Publishing…' : existingProjectId ? 'Approve existing project' : 'Approve & Publish' }}
            </button>
            <button type="button" class="inline-flex h-11 items-center justify-center rounded-lg border border-catalog-border px-4 text-sm font-semibold text-catalog-foreground disabled:opacity-60" :disabled="action !== ''" @click="reject">
              {{ action === 'reject' ? 'Rejecting…' : 'Reject Submission' }}
            </button>
          </div>
        </form>
        <p v-else-if="!detail && !detailError" role="status" class="text-sm text-catalog-muted-foreground">Loading submission…</p>
      </section>
    </template>
  </section>
</template>
