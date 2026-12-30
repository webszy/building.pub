import { participationRule, trustRule } from '~~/shared/agent-contract'

export function useAgentPrompt() {
  const origin = useState<string>('agent-origin', () => '')
  const endpoint = origin.value + '/api/mcp'
  const base = origin.value + '/api/v1'
  const agentPrompt = `Use building.pub MCP (${endpoint}) to research [software name or official URL]. Ask me for the software if I haven't specified it.

Check search_projects by official URL, then get_project for any match. Verify the developer from official sources and check search_builders and get_builder. Cite your sources, leave out unknown facts and keep private information out of the listing. ${trustRule}

If the project already exists, return its public link and stop. Otherwise, read get_submission_schema and show me a draft. Include a builder only with public evidence. ${participationRule} Show me ${origin.value}/terms and ${origin.value}/privacy first. Only after I confirm both the declaration and the draft, use submit_project once with adultTermsAccepted and confirmed set to true. Reuse the same idempotency key on retries. Return the review link and any separate builder link. Never claim ownership or report a pending submission as published.`
  const copied = ref(false)
  const copyFailed = ref(false)
  let timer: ReturnType<typeof setTimeout>
  onBeforeUnmount(() => clearTimeout(timer))
  async function copyPrompt() {
    clearTimeout(timer)
    copyFailed.value = copied.value = false
    try {
      await navigator.clipboard.writeText(agentPrompt)
      copied.value = true
      timer = setTimeout(() => { copied.value = false }, 2500)
    } catch {
      copyFailed.value = true
    }
  }
  return { origin, endpoint, base, agentPrompt, copied, copyFailed, copyPrompt }
}
