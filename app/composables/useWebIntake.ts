import { useAuth } from '@clerk/nuxt/composables'
import type { Acceptance, Confirmation } from '~~/shared/web-receipts'
import { ads } from '~/utils/site-ads'

export type Ticket = Confirmation & { code?: string }

export function useApplicant() {
  const auth = import.meta.client && useRuntimeConfig().public.clerkConfigured ? useAuth() : null
  return computed(() => auth && !auth.isLoaded.value ? '' : auth?.userId.value || 'guest')
}

function privateCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('')
}

export function useWebIntake() {
  const owner = useApplicant()
  const tickets = ref<Ticket[]>([])
  const busy = ref(false)
  const error = ref('')
  // In-memory only. Keep the same pair through transport failures.
  let batchId = ''
  let codes: string[] = []
  let generation = 0
  function reset() {
    generation++
    batchId = ''
    codes = []
    tickets.value = []
    error.value = ''
    busy.value = false
  }
  watch(owner, reset, { flush: 'sync' })
  onBeforeUnmount(reset)

  async function send(payload: Record<string, unknown>, count = 1, signal?: AbortSignal) {
    if (busy.value || !owner.value || tickets.value.length) return
    const attempt = generation
    busy.value = true
    error.value = ''
    try {
      if (!batchId) {
        batchId = crypto.randomUUID()
        codes = owner.value === 'guest' ? [privateCode(), privateCode()] : []
      }
      const response = await $fetch<{ success: true, data: Acceptance }>('/api/submissions/web', {
        method: 'POST', retry: 0, signal, timeout: 12000, body: { ...payload, batchId, codes: codes.slice(0, count) },
      })
      if (attempt !== generation || signal?.aborted) return
      const { receipts, replay, guest } = response.data
      if (!response.success || receipts.length !== count || guest !== !!codes.length) throw new Error('Invalid receipt')
      tickets.value = receipts.map((item, index) => ({ ...item, code: codes[index] }))
      const project = receipts.find(item => item.kind === 'project')
      if (project && !replay) ads.track('submit_product', { conversion_id: project.id, conversion_time: project.submittedAt })
      return receipts[0]
    } catch (cause) {
      if (attempt === generation) {
        const messages: Record<string, string> = {
          BUILDER_CONFLICT: 'Check this profile and its links. Choose an existing builder if available.',
          ALREADY_PENDING: 'This project is already awaiting review.',
          ALREADY_PUBLISHED: 'This project is already public. Go back and check the link.',
          INVALID_BODY: 'Check your details, contact and public sources.',
          STALE_REVISION: 'A previous attempt was received. Retry with the original details.',
          RATE_LIMITED: 'Too many attempts. Wait before trying again.',
          PAYLOAD_TOO_LARGE: 'Shorten your text and URLs before trying again.',
        }
        error.value = messages[(cause as { data?: { code?: string } }).data?.code ?? '']
          ?? 'We could not confirm receipt. Retry here without refreshing.'
      }
    } finally {
      if (attempt === generation) busy.value = false
    }
  }
  return { owner, tickets, send, reset, busy, error }
}
