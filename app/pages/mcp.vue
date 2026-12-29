<script setup lang="ts">
import { tools, trustRule } from '~~/shared/agent-contract'
import { PROJECT_HOURLY_LIMIT, SUBMISSION_GLOBAL_LIMIT, SUBMISSION_IP_LIMIT } from '~~/shared/submissions'

definePageMeta({
  middleware: () => {
    // The server resolves this environment's endpoints from APP_URL.
    if (import.meta.client && !useNuxtApp().isHydrating) return navigateTo('/mcp', { external: true })
  },
})
usePageMeta({
  title: 'MCP & API · building.pub',
  description: 'Connect an agent to search public projects and builders, check for duplicates and submit a listing for human review.',
  path: '/mcp',
})
const origin = useState<string>('agent-origin', () => useRequestEvent()?.context.agentOrigin ?? '')
const endpoint = origin.value + '/api/mcp'
const base = origin.value + '/api/v1'
const agentPrompt = `Use building.pub MCP (${endpoint}) to research [software name or official URL]. Ask me for the software if I haven't specified it.

Check search_projects by official URL, then get_project for any match. Verify the developer from official sources and check search_builders and get_builder. Cite your sources, leave out unknown facts and keep private information out of the listing. ${trustRule}

If the project already exists, return its public link and stop. Otherwise, read get_submission_schema and show me a draft. Include a builder only with public evidence. After I confirm, use submit_project once. Reuse the same idempotency key on retries. Return the review link and any separate builder link. Never claim ownership or report a pending submission as published.`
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
</script>

<template>
  <article class="mx-auto w-full max-w-3xl space-y-9 pb-10 text-sm leading-6 wrap-anywhere">
    <header class="space-y-3">
      <p class="text-xs font-semibold tracking-[0.14em] text-catalog-primary uppercase">MCP &amp; API</p>
      <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">Connect your agent</h1>
      <p class="max-w-2xl text-base leading-7 text-catalog-muted-foreground">
        Search public projects and builders, check for duplicates and recommend a listing for human review.
        No building.pub account or API token is required.
      </p>
    </header>

    <section class="space-y-3 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-7">
      <div class="flex flex-wrap items-center gap-3">
        <h2 class="text-xl font-semibold tracking-tight">Remote MCP</h2>
        <UBadge color="neutral" variant="soft">Streamable HTTP</UBadge>
      </div>
      <p>Add this server URL in Codex or another MCP client that supports Streamable HTTP.</p>
      <code class="block rounded-lg bg-catalog-muted px-4 py-3 text-catalog-foreground select-all">{{ endpoint }}</code>
      <p class="text-catalog-muted-foreground">
        Supported protocol versions are 2026-07-28, 2025-11-25 and 2025-06-18. Staging requires separate access.
        <span v-if="!origin">Prefix relative paths with your trusted server origin.</span>
      </p>
      <details class="border-t border-catalog-border pt-3">
        <summary class="cursor-pointer font-medium">Run the stdio adapter locally</summary>
        <p class="mt-3">From a checkout with dependencies installed, configure your client to run Node in the repository root.</p>
        <code class="mt-2 block rounded-lg bg-catalog-muted p-3 whitespace-pre-wrap select-all">BUILDING_PUB_API_BASE_URL={{ base }} node scripts/mcp/server.mjs</code>
        <p class="mt-2 text-catalog-muted-foreground">Use HTTPS except on loopback. The base URL must end in <code>/api/v1</code>.</p>
      </details>
    </section>

    <section class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-semibold tracking-tight">Research a project</h2>
        <UButton :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" @click="copyPrompt">
          <span aria-live="polite">{{ copied ? 'Copied' : 'Copy Prompt' }}</span>
        </UButton>
      </div>
      <p>Replace the bracketed text with the software you want to look up, then paste the prompt into your connected agent.</p>
      <p v-if="copyFailed" role="status">Couldn't copy automatically. Select and copy the prompt below.</p>
      <blockquote class="border-l-2 border-catalog-border pl-4 whitespace-pre-line text-catalog-muted-foreground select-all">{{ agentPrompt }}</blockquote>
    </section>

    <section class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-xl font-semibold tracking-tight">Tools and HTTP API</h2>
        <a href="/api/v1/submission-schema" class="font-medium text-catalog-primary underline-offset-4 hover:underline">Live schema and limits</a>
      </div>
      <p>Search by one field at a time. For example, check whether Nuxt is listed by running this read-only request.</p>
      <code class="block rounded-lg bg-catalog-muted p-4 select-all">curl -G '{{ base }}/projects' --data-urlencode 'url=https://nuxt.com/'</code>
      <dl class="divide-y divide-catalog-border border-y border-catalog-border">
        <div v-for="(tool, name) in tools" :key="name" class="grid min-w-0 gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-5">
          <dt class="font-mono font-semibold">{{ name }}</dt>
          <dd class="min-w-0 space-y-1">
            <code class="text-[13px] text-catalog-primary">{{ tool.method }} /api/v1{{ tool.path }}</code>
            <p class="text-catalog-muted-foreground">{{ tool.description }}</p>
            <details v-if="Object.keys(tool.inputSchema.properties).length">
              <summary class="cursor-pointer text-[13px] font-medium">MCP arguments</summary>
              <ul class="mt-1 flex flex-wrap gap-1">
                <li v-for="key in Object.keys(tool.inputSchema.properties)" :key="key" class="rounded bg-catalog-muted px-2 text-xs leading-6">
                  <code>{{ key }}</code><span v-if="tool.inputSchema.required.includes(key)"> · required</span>
                </li>
              </ul>
            </details>
          </dd>
        </div>
      </dl>
      <p>Pass <code>idOrSlug</code> as <code>slug:example</code> or <code>id:123</code>. Paged searches and builder works accept <code>page</code> from 1 to 1000 and <code>pageSize</code> from 1 to 20.</p>
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-semibold tracking-tight">Submit for review</h2>
      <p>Read the live schema before writing. Send direct API requests from a non-browser client with <code>Content-Type: application/json</code>. Project and builder submissions require <code>confirmed: true</code> and a new random key. Use <code>idempotencyKey</code> in MCP or the <code>Idempotency-Key</code> header over HTTP. Include a random <code>batchId</code> for each group of projects.</p>
      <p><code>202 accepted</code> returns a review <code>url</code> and, for a joint submission, a separate <code>builderUrl</code>. Each link redirects once its listing is approved and public. <code>200 already_exists</code> links to an existing listing. Agents cannot approve, claim or manage listings.</p>
      <p>For one publication notice, enter your own address on the waiting page. It takes priority over a project contact verified by an editor. Never guess an address or put private details in public fields.</p>
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-semibold tracking-tight">Limits and retries</h2>
      <p>Remote MCP requests can be up to 20 KiB. Submission arguments are limited to 16 KiB and contact candidates to 4 KiB. Default shared limits per IP are {{ SUBMISSION_IP_LIMIT }} submissions per minute and {{ PROJECT_HOURLY_LIMIT }} projects per hour. The site accepts up to {{ SUBMISSION_GLOBAL_LIMIT }} submissions per hour.</p>
      <p>Check <code>code</code> and any <code>fields</code> on failure. Correct invalid fields (400), resolve duplicates or key conflicts (409), and reduce oversized requests (413). For rate limits (429), respect <code>Retry-After</code>. If a request times out, retry with the same key and identical data.</p>
    </section>
  </article>
</template>
