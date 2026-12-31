<script setup lang="ts">
import type { Confirmation, Progress } from '~~/shared/web-receipts'

definePageMeta({ key: route => route.fullPath })
if (import.meta.server) useResponseHeader('cache-control').value = 'private, no-store'
if (import.meta.server) useResponseHeader('x-robots-tag').value = 'noindex, nofollow'
const { query } = useRoute()
const change = query.action === 'update' || query.action === 'removal'
const { owner, send, error, tickets, busy } = useWebIntake()
const reason = ref('')
const sourceUrl = ref('')
const id = ref('')
const code = ref('')
const mine = ref<Confirmation[]>([])
const receipt = ref<Progress | null>(null)
const reply = ref('')
const short = ref('')
const long = ref('')
const confirming = ref(false)
const saved = ref('')
const active = computed(() => receipt.value && ['pending', 'needs information'].includes(receipt.value.status))
const signedIn = computed(() => !!owner.value && owner.value !== 'guest')
const title = computed(() => signedIn.value || change ? 'My submissions' : 'Track submission')
useSeoMeta({ title: () => title.value + ' · building.pub', robots: 'noindex, nofollow' })
let sequence = 0
function clear() {
  sequence++
  receipt.value = null
  confirming.value = false
  reply.value = short.value = long.value = saved.value = error.value = ''
}
async function loadMine() {
  clear()
  const current = owner.value
  mine.value = []
  code.value = id.value = reason.value = sourceUrl.value = ''
  if (!signedIn.value || change) return
  try {
    const result = await $fetch('/api/submissions/mine', { retry: 0 })
    if (owner.value === current && result.success) mine.value = result.data
  } catch {
    if (owner.value === current) error.value = 'Could not load your submissions. Refresh to retry.'
  }
}
onMounted(loadMine)
watch(owner, loadMine, { flush: 'sync' })
async function follow(action: 'read' | 'withdraw' | 'supplement', selected?: string) {
  if (busy.value) return
  if (action === 'read') clear()
  if (selected) {
    id.value = selected
    code.value = ''
  }
  const current = ++sequence
  const previous = receipt.value
  const builder = previous?.kind === 'builder'
  busy.value = true
  saved.value = error.value = ''
  try {
    const response = await $fetch('/api/submissions/receipt', {
      method: 'POST', retry: 0,
      body: { action, id: id.value.trim(), code: code.value.trim() || undefined, revision: previous?.revision,
        ...action === 'supplement' && { reply: reply.value,
          [builder ? 'headline' : 'tagline']: short.value.trim() || undefined,
          [builder ? 'bio' : 'description']: long.value.trim() || undefined } },
    })
    if (sequence !== current || !response.success) return
    receipt.value = response.data
    confirming.value = false
    reply.value = short.value = long.value = ''
    if (action === 'supplement') saved.value = 'Additional information sent for review.'
  } catch {
    if (sequence !== current) return
    error.value = action === 'read' ? 'Unable to open this request. Check the ID, private code or signed-in account.'
      : 'This change was not confirmed. Check the latest status before trying again.'
  } finally {
    if (sequence === current) busy.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-6 py-4">
    <NuxtLink to="/submit" class="text-sm text-catalog-primary">← Submit</NuxtLink>
    <SubmitReceipts v-if="tickets.length" :tickets="tickets" />
    <form v-else-if="change" class="space-y-5 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-8" @submit.prevent="send({ relationship: 'recommender', change: { action: query.action, targetType: query.target, targetId: query.id, reason, sourceUrl } })">
      <h1 class="text-2xl font-bold">{{ query.action === 'update' ? 'Suggest an update' : 'Request removal' }}</h1>
      <p v-if="query.action === 'removal'" class="text-sm">
        {{ query.target === 'credit' ? 'Remove only this project credit. A profile needs at least one public project to stay visible.'
          : query.target === 'builder' ? 'Hide this profile. Independently sourced credits may remain on projects.'
            : 'Remove this project from the public directory.' }}
      </p>
      <p class="text-sm wrap-anywhere">{{ query.target }} · {{ query.id }}</p>
      <p class="text-sm">Only reviewers see these details. The listing stays unchanged until an editor takes action.</p>
      <UFormField label="Reason and requested changes" required><UTextarea v-model="reason" required maxlength="2000" class="w-full" /></UFormField>
      <UFormField label="Public evidence URL" required><UInput v-model="sourceUrl" required type="url" maxlength="2000" class="w-full" /></UFormField>
      <UButton type="submit" :loading="busy" :disabled="!owner">Submit for review</UButton>
    </form>
    <template v-else>
      <h1 class="text-3xl font-bold tracking-tight">{{ title }}</h1>
      <section v-if="signedIn" class="space-y-3">
        <p v-if="!mine.length">No submissions attached to this account.</p>
        <button v-for="item in mine" :key="item.id" type="button" class="block w-full rounded-xl border border-catalog-border p-3 text-left text-sm wrap-anywhere hover:bg-catalog-muted" :disabled="busy" @click="follow('read', item.id)">
          <strong class="capitalize">{{ item.kind }}</strong> · {{ item.submittedAt.slice(0, 10) }} · {{ item.id }}
        </button>
      </section>
      <form class="space-y-4 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-7" autocomplete="off" @submit.prevent="follow('read')">
        <p>Guest submissions require the matching private code. Lost codes cannot be recovered.</p>
        <UFormField label="Submission ID" required>
          <UInput v-model="id" required :disabled="busy" maxlength="80" class="w-full" @update:model-value="clear" />
        </UFormField>
        <UFormField label="Private code" :help="signedIn ? 'Leave blank for your signed-in submissions.' : undefined">
          <UInput v-model="code" autocomplete="off" type="password" :disabled="busy" maxlength="128" class="w-full" @update:model-value="clear" />
        </UFormField>
        <UButton type="submit" :loading="busy">Check status</UButton>
      </form>
      <section v-if="receipt" class="space-y-4 rounded-[20px] border border-catalog-border p-5 wrap-anywhere sm:p-7" aria-live="polite">
        <h2 class="text-xl font-semibold capitalize">{{ receipt.kind }} · {{ receipt.status }}</h2>
        <p class="font-mono text-xs">{{ receipt.id }}</p>
        <p v-if="receipt.feedback">Reviewer feedback · {{ receipt.feedback }}</p>
        <p v-if="saved">{{ saved }}</p>
        <p v-if="receipt.credited !== null">{{ receipt.credited ? 'Verified public credit' : 'Credit not public' }}</p>
        <UButton v-if="receipt.publicPath" :to="receipt.publicPath">{{ receipt.kind === 'builder' ? 'View Builder' : 'View Project' }}</UButton>
        <p v-else-if="receipt.status === 'approved' && !['update', 'removal'].includes(receipt.kind)">Approved · Public page unavailable</p>
        <template v-if="active">
          <form v-if="!['update', 'removal'].includes(receipt.kind)" class="space-y-3" @submit.prevent="follow('supplement')">
            <UFormField label="Message to reviewer" required><UTextarea v-model="reply" required maxlength="2000" class="w-full" /></UFormField>
            <details v-if="receipt.kind !== 'credit'" class="space-y-3">
              <summary class="cursor-pointer text-sm font-semibold">Update public text for review</summary>
              <UFormField :label="receipt.kind === 'builder' ? 'New headline' : 'New tagline'"><UInput v-model="short" maxlength="140" class="w-full" /></UFormField>
              <UFormField :label="receipt.kind === 'builder' ? 'New bio' : 'New description'"><UTextarea v-model="long" maxlength="2000" class="w-full" /></UFormField>
            </details>
            <UButton type="submit" :disabled="busy">Send supplement</UButton>
          </form>
          <UButton v-if="!confirming" variant="outline" color="error" :disabled="busy" @click="confirming = true">Withdraw request</UButton>
          <div v-else class="space-y-3">
            <p>Withdraw this {{ receipt.kind }} request ({{ receipt.id }})? Other requests will stay unchanged.</p>
            <UButton color="error" :disabled="busy" @click="follow('withdraw')">Confirm withdrawal</UButton>
            <UButton variant="ghost" @click="confirming = false">Cancel</UButton>
          </div>
        </template>
      </section>
    </template>
    <p v-if="error" role="alert" class="text-error">{{ error }}</p>
  </div>
</template>
