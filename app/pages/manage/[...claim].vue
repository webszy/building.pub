<script setup lang="ts">
import { claimLabels, type Claim, type ManagedResource, type ManageData, type ResourceKind } from '~~/shared/claims'
import { isProjectSlug } from '~~/shared/submissions'
import { isContactSourceUrl } from '~~/shared/submission-email'
import type { BuilderDetailResponse } from '~~/shared/builders'
import type { ProjectDetailResponse } from '~~/shared/projects'

definePageMeta({
  key: route => route.path,
  validate: to => /^\/manage(?:\/(?:project|builder|credit)\/[a-z0-9-]{1,80})?\/?$/.test(to.path),
  middleware: async (to) => {
    if (import.meta.client && useNuxtApp().isHydrating) return
    const { signedIn } = await useRequestFetch()('/api/auth/access', { retry: 0 })
    if (!signedIn) return navigateTo({ path: '/login', query: { returnTo: to.path.replace(/\/$/, '') } })
  },
})
usePageMeta({ title: 'My listings', robots: 'noindex, nofollow' })
if (import.meta.server) {
  useResponseHeader('cache-control').value = 'private, no-store'
  useResponseHeader('x-robots-tag').value = 'noindex, nofollow'
  useResponseHeader('referrer-policy').value = 'no-referrer'
}

const path = useRoute().path.replace(/\/$/, '')
const [, , kind, slug] = path.split('/')
const owner = useApplicant()
const data = ref<ManageData>()
const candidate = ref<{ kind: ResourceKind | 'credit', target: string, name: string, disputed: boolean }>()
const reply = ref<Claim>()
const proof = reactive({ sourceUrl: '', evidence: '', confirmed: false, adultTermsAccepted: false })
const editing = ref<ManagedResource>()
const draft = reactive({ name: '', summary: '', description: '' })
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const groups = [
  { kind: 'project', title: 'My Projects', to: '/directory', link: 'Browse projects' },
  { kind: 'builder', title: 'My Builder', to: '/builders', link: 'Browse builders' },
].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind))
const pending = computed(() => data.value?.claims.find(row => row.kind === candidate.value?.kind
  && row.target === candidate.value?.target && (row.status === 'pending' || row.status === 'needs_info')))
const proposal = computed(() => reply.value ?? (!pending.value ? candidate.value : undefined))
const reviewing = (item: ManagedResource) => data.value?.changes.some(row =>
  row.kind === item.kind && row.target === item.id && row.status === 'pending')
const operation = { edit: 'Edit', withdraw: 'Unpublish', restore: 'Republish' }
const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString('en')
let version = 0

function resetForms() {
  editing.value = reply.value = undefined
  Object.assign(proof, { sourceUrl: '', evidence: '', confirmed: false, adultTermsAccepted: false })
  Object.assign(draft, { name: '', summary: '', description: '' })
}

// Keep applicant records in the mounted page only. Discard late responses on account changes.
async function load() {
  const attempt = ++version
  loading.value = true
  error.value = ''
  data.value = candidate.value = undefined
  resetForms()
  try {
    const result = await $fetch<{ success: true, data: ManageData }>('/api/manage', { retry: 0 })
    if (attempt !== version) return
    data.value = result.data
    // A manager arriving through a listing link should see that listing first.
    data.value.resources.sort((a, b) => Number(b.slug === slug) - Number(a.slug === slug))
    if (kind === 'credit' && slug && isProjectSlug(slug)) {
      const entry = await $fetch<ProjectDetailResponse>('/api/projects/' + slug, { retry: 0 })
      if (attempt !== version) return
      if (!entry.success || !entry.data.credit) throw new Error()
      const { id, name } = entry.data.credit
      candidate.value = { kind, target: id, name, disputed: false }
    } else if ((kind === 'project' || kind === 'builder') && slug && isProjectSlug(slug)
      && !result.data.resources.some(row => row.kind === kind && row.slug === slug)) {
      const endpoint = kind === 'project' ? '/api/projects/' : '/api/builders/'
      const entry = await $fetch<ProjectDetailResponse | BuilderDetailResponse>(endpoint + slug, { retry: 0 })
      if (attempt !== version) return
      if (!entry.success || entry.data.slug !== slug) throw new Error()
      candidate.value = { kind, target: entry.data.id, name: entry.data.name, disputed: entry.data.claimStatus === 'claimed' }
    }
  } catch {
    if (attempt === version) error.value = data.value
      ? 'This listing is unavailable for a claim.'
      : 'Could not load your listings. Refresh to try again.'
  } finally {
    if (attempt === version) loading.value = false
  }
}

onMounted(() => {
  watch(owner, (user) => {
    version++
    resetForms()
    data.value = candidate.value = undefined
    notice.value = error.value = ''
    busy.value = false
    loading.value = true
    if (!user) return
    if (user === 'guest') return navigateTo({ path: '/login', query: { returnTo: path } })
    void load()
  }, { immediate: true, flush: 'sync' })
})
onBeforeUnmount(() => { version++ })

async function send(body: Record<string, unknown>, message: string) {
  if (busy.value || !data.value) return
  const attempt = version
  busy.value = true
  error.value = notice.value = ''
  try {
    const result = await $fetch<{ success: boolean }>('/api/manage', {
      method: 'POST', body: { ...body, confirmed: true }, retry: 0,
    })
    if (attempt !== version) return
    if (!result.success) throw new Error()
    notice.value = message
    busy.value = false
    if (body.kind === 'credit') return navigateTo('/manage')
    await load()
  } catch {
    if (attempt !== version) return
    busy.value = false
    error.value = 'Could not save this request. Check your details and refresh to verify current access.'
  }
}

function claim() {
  const item = proposal.value
  if (!item || !proof.confirmed || !proof.adultTermsAccepted || proof.evidence.trim().length < 10) return
  const sourceUrl = proof.sourceUrl.trim()
  if (!sourceUrl.startsWith('https://') || !isContactSourceUrl(sourceUrl)) {
    error.value = 'Provide a public HTTPS page that reviewers can open.'
    return
  }
  const request = reply.value
    ? { action: 'supplement', id: reply.value.id, revision: reply.value.revision }
    : { action: 'claim', kind: item.kind, target: item.target }
  return send({ ...request, adultTermsAccepted: proof.adultTermsAccepted, sourceUrl, evidence: proof.evidence.trim() }, 'Claim submitted for review.')
}

function supplement(row: Claim) {
  resetForms()
  reply.value = row
  nextTick(() => document.getElementById('claim-proof')?.scrollIntoView({ block: 'start' }))
}

function edit(item: ManagedResource) {
  editing.value = item
  Object.assign(draft, { name: item.name, summary: item.summary ?? '', description: item.description ?? '' })
}

function withdraw(item: ManagedResource) {
  if (!window.confirm(`Request removal of ${item.name} from the public directory? It stays live until approved.`)) return
  return send({ action: 'withdraw', kind: item.kind, target: item.id }, 'Unpublish request submitted for review.')
}

function profileConsent(id: string, revision: number, publish: boolean) {
  if (!window.confirm(publish
    ? 'I am the person on this profile. I consent to publishing the displayed details and links on building.pub.'
    : 'Hide this profile now? Independently sourced project credits may remain visible.')) return
  return send({ id, revision, action: publish ? 'publish-profile' : 'hide-profile', consent: publish || undefined },
    publish ? 'Profile published.' : 'Profile hidden.')
}

function release(item: ManagedResource) {
  const row = data.value?.claims.find(c => c.id === item.claimId && c.status === 'approved')
  if (!row || !window.confirm(`Give up access to ${item.name}? Pending changes will be cancelled. The listing and its credits will stay intact.`)) return
  return send({ action: 'release', id: row.id, revision: row.revision }, 'Management access released.')
}
</script>

<template>
  <section class="mx-auto max-w-3xl space-y-6 pb-10">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-3xl font-bold tracking-tight">My listings</h1>
      <div class="flex gap-2">
        <UButton to="/submissions" color="neutral" variant="ghost">My submissions</UButton>
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :disabled="loading || busy" @click="load">Refresh</UButton>
      </div>
    </header>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
    <p v-if="notice" role="status" class="text-sm text-catalog-primary">{{ notice }}</p>
    <p v-if="loading" role="status" class="text-sm">Loading your listings…</p>
    <template v-else-if="data">
      <form v-if="proposal" id="claim-proof" method="post" autocomplete="off" class="space-y-4 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-7" @submit.prevent="claim">
        <h2 class="text-xl font-semibold wrap-anywhere">{{ reply ? 'Add evidence for' : candidate?.disputed ? 'Dispute access to' : 'Claim' }} {{ proposal.name }}</h2>
        <p v-if="reply?.feedback" class="text-sm whitespace-pre-line wrap-anywhere">{{ reply.feedback }}</p>
        <p v-if="reply" class="text-sm">Include all relevant evidence. This replaces your previous response.</p>
        <p class="text-sm text-catalog-muted-foreground">
          An editor will verify your authority to manage this {{ proposal.kind }}. Public credits and access to other listings stay separate.
          {{ proposal.kind !== 'project' ? 'A claim does not publish a personal profile. After identity verification you can choose whether to publish it.' : '' }}
        </p>
        <UFormField label="Public proof URL" required description="Use an official HTTPS page or repository that shows your authority. A homepage alone is insufficient.">
          <UInput v-model="proof.sourceUrl" required type="url" :disabled="busy" pattern="https://.+" maxlength="2000" class="w-full" />
        </UFormField>
        <UFormField label="Evidence for the reviewer" required description="Explain where to verify your role. Omit passwords, keys, private screenshots and unrelated personal information.">
          <UTextarea v-model="proof.evidence" required :disabled="busy" minlength="10" maxlength="2000" class="w-full" />
        </UFormField>
        <UiParticipationConsent v-model="proof.adultTermsAccepted" :disabled="busy" />
        <UCheckbox v-model="proof.confirmed" :disabled="busy" required label="I am authorized to manage this listing." />
        <div class="flex gap-2">
          <UButton type="submit" :loading="busy" :disabled="!proof.confirmed || !proof.adultTermsAccepted || proof.evidence.trim().length < 10">
            {{ reply ? 'Send evidence' : candidate?.disputed ? 'Submit dispute' : 'Submit claim' }}
          </UButton>
          <UButton v-if="reply" color="neutral" variant="ghost" :disabled="busy" @click="resetForms">Cancel</UButton>
        </div>
      </form>
      <p v-else-if="pending" class="text-sm wrap-anywhere">{{ pending.name }} · {{ claimLabels[pending.status] }}. See My claims below.</p>

      <section v-for="group in groups" :key="group.kind" class="space-y-3">
        <h2 class="text-xl font-semibold">{{ group.title }}</h2>
        <div v-if="!data.resources.some(row => row.kind === group.kind)" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-catalog-border p-4 text-sm">
          <p>Open a {{ group.kind }} listing to claim it.</p>
          <UButton :to="group.to" color="neutral" variant="soft">{{ group.link }}</UButton>
        </div>
        <article v-for="item in data.resources.filter(row => row.kind === group.kind)" :key="item.id" class="space-y-4 rounded-xl border border-catalog-border bg-catalog-card p-5">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-semibold wrap-anywhere">{{ item.name }}</h3>
            <UBadge color="neutral" variant="soft">{{ item.published ? 'Public' : 'Not public' }}</UBadge>
            <UBadge v-if="reviewing(item)" variant="soft">Pending review</UBadge>
            <NuxtLink v-if="item.published" :to="`/${item.kind === 'project' ? 'product' : 'builder'}/${item.slug}`" class="text-sm text-catalog-primary">View listing</NuxtLink>
          </div>
          <div v-if="item.profile && !item.profile.consented" class="space-y-2 text-sm wrap-anywhere">
            <p v-if="!item.profile.verified">Personal publication requires a separate identity check by an editor.</p>
            <template v-else>
              <p>Review your name, profile address, biography, avatar and links before publishing. You can hide your profile at any time.</p>
              <p>/builder/{{ item.slug }}</p>
              <p>{{ item.summary }}</p>
              <p class="whitespace-pre-line">{{ item.description }}</p>
              <p v-for="(url, index) in item.profile.links" :key="index">{{ url }}</p>
              <UButton :disabled="busy" @click="profileConsent(item.claimId, item.profile.revision, true)">Consent and publish my profile</UButton>
            </template>
          </div>
          <form v-if="editing?.claimId === item.claimId" method="post" class="space-y-3" @submit.prevent="send({ action: 'edit', kind: item.kind, target: item.id, ...draft }, 'Changes submitted for review. The current version stays public until approved.')">
            <UFormField label="Name" required><UInput v-model="draft.name" required maxlength="80" class="w-full" /></UFormField>
            <UFormField :label="item.kind === 'project' ? 'Tagline' : 'Headline'"><UInput v-model="draft.summary" maxlength="140" class="w-full" /></UFormField>
            <UFormField :label="item.kind === 'project' ? 'Description' : 'Bio'"><UTextarea v-model="draft.description" maxlength="2000" class="w-full" /></UFormField>
            <UButton type="submit" :loading="busy" :disabled="!draft.name.trim()">Submit edits for review</UButton>
            <UButton color="neutral" variant="ghost" :disabled="busy" @click="editing = undefined">Cancel</UButton>
          </form>
          <div v-else class="flex flex-wrap gap-2">
            <UButton v-if="item.profile?.consented" :disabled="busy" variant="outline" @click="profileConsent(item.claimId, item.profile.revision, false)">Withdraw consent and hide profile</UButton>
            <template v-if="item.published && !reviewing(item)">
              <UButton :disabled="busy" @click="edit(item)">Edit details</UButton>
              <UButton v-if="!item.profile" :disabled="busy" color="neutral" variant="outline" @click="withdraw(item)">Request unpublish</UButton>
            </template>
            <UButton :disabled="busy" color="error" variant="ghost" @click="release(item)">Give up access</UButton>
          </div>
        </article>
      </section>

      <section class="space-y-3">
        <h2 class="text-xl font-semibold">My claims</h2>
        <p v-if="!data.claims.length" class="text-sm text-catalog-muted-foreground">No claims yet.</p>
        <article v-for="row in data.claims" :key="row.id" class="space-y-2 border-t border-catalog-border pt-3 text-sm wrap-anywhere">
          <p><strong>{{ row.name }}</strong> · {{ row.kind }} · {{ date(row.created) }} · {{ claimLabels[row.status] }}</p>
          <UButton v-if="row.consented && row.status === 'revoked'" :disabled="busy" variant="outline" @click="profileConsent(row.id, row.revision, false)">Withdraw profile consent</UButton>
          <p v-if="row.feedback" class="whitespace-pre-line">{{ row.feedback }}</p>
          <UButton v-if="row.status === 'needs_info'" :disabled="busy" size="sm" @click="supplement(row)">Add evidence</UButton>
        </article>
      </section>
      <section v-if="data.changes.length" class="space-y-3">
        <h2 class="text-xl font-semibold">Publication requests</h2>
        <p v-for="row in data.changes" :key="row.id" class="border-t border-catalog-border pt-3 text-sm wrap-anywhere">
          <strong>{{ data.claims.find(c => c.kind === row.kind && c.target === row.target)?.name || row.kind }}</strong>
          · {{ operation[row.operation] }} · {{ date(row.created) }} · <span class="capitalize">{{ row.status }}</span>
        </p>
      </section>
    </template>
  </section>
</template>
