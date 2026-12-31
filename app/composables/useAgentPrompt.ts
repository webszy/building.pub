import { participationRule, trustRule } from '~~/shared/agent-contract'

export function useAgentPrompt(feedbackMs = 2500) {
  const origin = useState<string>('agent-origin', () => '')
  const endpoint = origin.value + '/api/mcp'
  const base = origin.value + '/api/v1'
  const agentPrompt = `Help me submit a listing to building.pub. Use my language. Start with question 1 only. Ask one question at a time and wait for my reply. Skip details I’ve already shared.

1. Are you submitting a Builder or a Project?
2. What’s the URL? For a Builder, ask for their public profile or website. For a Project, ask for its official website.
3. What can you tell me about the Builder? Ask for their public name and whether they’re a person, team, company or organization. A short bio and public links are optional. For a Project, let me skip this if I don’t know.

Only then use building.pub MCP (${endpoint}). Verify facts against official sources, cite them and omit private details. ${trustRule}

For a Project, check the official URL with search_projects and verify matches with get_project. For a Builder, use search_builders and get_builder to check their identity. A name alone is insufficient. If the requested listing already exists, share its public link and stop.

Read get_submission_schema and ask for any missing required facts. For a new Project, verify any Builder I name. Credit them only if a public source confirms the connection. Include evidenceUrl and evidence, using builderId for an existing Builder or a nested builder for a new one. Otherwise, draft the Project alone.

Show me the draft and ask for approval. Separately, show me ${origin.value}/terms and ${origin.value}/privacy. ${participationRule}

Only after both confirmations, call submit_builder for a Builder or submit_project for a Project, once. Set adultTermsAccepted and confirmed to true. Use a fresh idempotencyKey and, for a Project, a fresh batchId. Reuse the same key and payload on retries. Return the review link and any builderUrl. Never claim ownership or report a pending submission as published.`
  const copied = ref(false)
  const copyFailed = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0

  function resetCopy() {
    generation++
    clearTimeout(timer)
    copyFailed.value = copied.value = false
  }

  onBeforeUnmount(resetCopy)
  async function copyPrompt() {
    resetCopy()
    const current = generation
    try {
      await navigator.clipboard.writeText(agentPrompt)
      if (current !== generation) return
      copied.value = true
      timer = setTimeout(() => { copied.value = false }, feedbackMs)
    } catch {
      if (current === generation) copyFailed.value = true
    }
  }
  return { origin, endpoint, base, agentPrompt, copied, copyFailed, copyPrompt, resetCopy }
}
