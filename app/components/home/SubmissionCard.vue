<script setup lang="ts">
import { SUBMISSION_URL_MAX } from '~~/shared/submissions'

const modes = [
  { name: 'Project', icon: 'i-lucide-layers', placeholder: 'Paste your project URL', action: 'Submit project' },
  { name: 'Builder', icon: 'i-lucide-user-round', placeholder: 'Paste your profile URL', action: 'Submit builder' },
] as const

const mode = ref<(typeof modes)[number]>(modes[0])
const urls = reactive({ Project: '', Builder: '' })
const method = ref('url')
const methods = computed(() => [
  { label: `${mode.value.name} URL`, value: 'url', slot: 'url', icon: 'i-lucide-link' },
  { label: 'AI Agent', value: 'agent', slot: 'agent', icon: 'i-lucide-bot', ui: { leadingIcon: 'size-[1.65em]' } },
])

const tabUi = {
  root: 'gap-4',
  list: 'rounded-[14px] p-1 bg-catalog-muted ring-1 ring-inset ring-catalog-border',
  indicator: 'hidden',
  // The trigger paints its own selected state, including before the indicator mounts.
  trigger: [
    'basis-0 min-h-10 gap-2 rounded-[10px] border border-transparent px-1 py-1 font-semibold text-[length:inherit] before:hidden',
    'data-[state=active]:bg-catalog-card data-[state=active]:border-catalog-input data-[state=active]:text-catalog-primary data-[state=active]:font-bold data-[state=active]:shadow-sm',
    'data-[state=inactive]:text-catalog-muted-foreground motion-reduce:transition-none',
  ].join(' '),
  label: 'whitespace-normal overflow-visible text-clip wrap-anywhere',
  leadingIcon: 'size-[1.35em]',
}

const { agentPrompt, copied, copyFailed, copyPrompt, resetCopy } = useAgentPrompt(2000)
watch([method, mode], resetCopy, { flush: 'sync' })
const options = ref<HTMLDetailsElement>()
const input = ref<HTMLInputElement>()

function selectMode(option: (typeof modes)[number]) {
  mode.value = option
  if (options.value) options.value.open = false
  nextTick(() => (input.value ?? options.value?.querySelector('summary'))?.focus())
}

function selectPrompt(event: FocusEvent) {
  if (event.target instanceof HTMLTextAreaElement) event.target.select()
}

function continueProject() {
  if (mode.value.name === 'Builder') return navigateTo({ path: '/submit', query: { type: 'builder', profileUrl: urls.Builder.trim() || undefined } })
  const projectUrl = urls.Project.trim()
  return navigateTo(projectUrl ? { path: '/submit', query: { projectUrl } } : '/submit')
}
</script>

<template>
  <div class="bp-submission bp-panel @container/submission border-catalog-border bg-catalog-hero min-w-0 rounded-[20px] border p-3.5 sm:p-[18px]">
    <details ref="options" class="group/options">
      <summary class="cursor-pointer list-none rounded-md [&::-webkit-details-marker]:hidden" title="Submission options">
        <h2 class="flex min-h-8 items-center gap-1.5 text-[clamp(1.0625rem,5.25cqi,1.375rem)] leading-tight font-bold tracking-[-0.04em]">
          <span class="max-w-[calc(100%-1.5em)] shrink-0">What are you building?</span>
          <span class="sr-only">Submission options</span>
          <UIcon name="i-lucide-chevron-down" class="text-catalog-muted-foreground size-[1em] shrink-0 group-open/options:rotate-180" aria-hidden="true" />
          <svg
            class="bp-paper-plane text-catalog-muted-foreground ml-auto w-[31%] min-w-0 max-w-36 shrink"
            viewBox="0 0 144 34" preserveAspectRatio="xMaxYMid slice" fill="none" aria-hidden="true"
          >
            <path d="M2 25C39 40 62 5 43 5C23 5 41 44 98 20" stroke="currentColor" stroke-dasharray="1.2 3.8" stroke-linecap="round" stroke-width="1.4" />
            <path d="M99 12 143 1 111 22Z" fill="var(--building-b)" />
            <path d="M111 22 143 1 112 31Z" fill="var(--building-ink)" />
            <path d="M112 31 118 18 143 1Z" fill="var(--brand)" />
            <path d="M118 18 143 1 130 29Z" fill="var(--building-a)" />
          </svg>
        </h2>
      </summary>

      <div role="group" aria-label="Submission type" class="mt-3 flex gap-2 text-sm">
        <button
          v-for="option in modes"
          :key="option.name"
          type="button"
          :aria-pressed="mode.name === option.name"
          class="hover:text-catalog-primary inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg border font-medium transition-colors"
          :class="mode.name === option.name ? 'text-catalog-primary border-catalog-primary bg-catalog-card' : 'border-catalog-border'"
          @click="selectMode(option)"
        >
          <UIcon :name="option.icon" class="size-4" aria-hidden="true" />
          {{ option.name }}
        </button>
      </div>
      <nav aria-label="Submission policies" class="text-catalog-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5">
        <NuxtLink to="/terms" class="hover:text-catalog-foreground underline underline-offset-4">Terms of Service</NuxtLink>
        <NuxtLink to="/privacy" class="hover:text-catalog-foreground underline underline-offset-4">Privacy Policy</NuxtLink>
      </nav>
    </details>

    <UTabs
      v-model="method"
      :items="methods"
      :ui="tabUi"
      class="methods mt-4"
      role="group"
      aria-label="Submission method"
    >
      <template #url>
        <form action="/submit" method="get" novalidate class="actions shadow-none!" @submit.prevent="continueProject">
          <input
            ref="input"
            v-model="urls[mode.name]"
            :name="mode.name === 'Builder' ? 'profileUrl' : 'projectUrl'"
            :aria-label="mode.placeholder"
            :placeholder="mode.placeholder"
            :maxlength="SUBMISSION_URL_MAX"
            type="url"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            class="bg-catalog-card border-catalog-input placeholder:text-catalog-muted-foreground hover:border-catalog-primary/40 focus:border-catalog-ring min-h-11 min-w-0 flex-1 rounded-[11px] border px-3 text-base"
          >
          <input v-if="mode.name === 'Builder'" type="hidden" name="type" value="builder">
          <button type="submit" class="bp-primary-action">
            {{ mode.action }}
            <UIcon name="i-lucide-arrow-right" class="size-[1.25em] shrink-0" aria-hidden="true" />
          </button>
        </form>
        <p class="hint">Review the details before submitting.</p>
      </template>

      <template #agent>
        <div class="actions">
          <button type="button" class="bp-primary-action flex-1" @click="copyPrompt">
            <UIcon :name="copied ? 'i-lucide-check' : 'i-lucide-copy'" class="size-[1.4em] shrink-0" aria-hidden="true" />
            <span aria-live="polite">{{ copied ? 'Copied!' : 'Copy prompt' }}</span>
          </button>
          <nav aria-label="Agent documentation">
            <NuxtLink to="/mcp" external target="_blank" aria-label="MCP setup (opens in a new tab)">
              MCP <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" />
            </NuxtLink>
            <NuxtLink to="/mcp#api" external target="_blank" aria-label="API reference (opens in a new tab)">
              API <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" />
            </NuxtLink>
          </nav>
        </div>
        <p class="hint" role="status">
          <template v-if="copyFailed">
            Couldn’t copy automatically. Select the text below or
            <NuxtLink to="/mcp#prompt" external target="_blank" class="underline">open the full prompt</NuxtLink>.
          </template>
          <template v-else>Paste the prompt into your coding agent.</template>
        </p>
        <textarea
          v-if="copyFailed"
          :value="agentPrompt"
          aria-label="Prompt to copy manually"
          class="mt-2 block w-full rounded-lg border border-catalog-input bg-catalog-card p-3 text-sm select-all"
          rows="5"
          readonly
          @focus="selectPrompt"
        />
      </template>
    </UTabs>
  </div>
</template>

<style scoped>
.methods {
  --muted: color-mix(in srgb, var(--hero) 62%, var(--border));
  font-size: clamp(0.8125rem, 4cqi, 1.0625rem);
}

.actions {
  display: flex;
  gap: 0.5rem;
}

.actions input:not(:focus, :hover) {
  border-color: color-mix(in srgb, var(--input) 80%, var(--muted-foreground));
}

.actions input::placeholder {
  font-size: clamp(0.8125rem, 4cqi, 1.0625rem);
}

.bp-primary-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.55em;
  min-height: 2.75rem;
  padding: 0.45em 0.8em;
  border-radius: 11px;
  background-color: var(--button);
  color: var(--primary-foreground);
  font-weight: 650;
  overflow-wrap: anywhere;
}

.bp-primary-action:hover {
  background-color: color-mix(in srgb, var(--button) 90%, var(--primary-foreground));
}

form .bp-primary-action { min-width: 41%; }

.actions nav {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  gap: clamp(0.25rem, 3cqi, 1rem);
  padding-inline-start: 2cqi;
}

.actions a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.2em;
  min-height: 2.75rem;
  padding-inline: 0.25rem;
  border-radius: 6px;
  color: var(--primary);
  font-weight: 600;
  text-underline-offset: 0.2em;
}

.actions a:hover { text-decoration: underline; }
.actions a :deep(svg) { width: 1.2em; height: 1.2em; }

.hint {
  margin-top: 0.875rem;
  color: var(--muted-foreground);
  font-size: clamp(0.8125rem, 3.65cqi, 0.9375rem);
  line-height: 1.4;
}

@container submission (width < 19rem) {
  .bp-paper-plane { height: 1.35rem; }
  .actions { flex-direction: column; }
  .actions nav { padding-inline-start: 0; }
}

@container submission (width < 17rem) {
  .hint { min-height: 2lh; text-wrap: balance; }
}
</style>
