<script setup lang="ts">
import { SUBMISSION_URL_MAX } from '~~/shared/submissions'

const modes = [
  { name: 'Project', icon: 'i-lucide-layers', placeholder: 'Enter your project URL' },
  { name: 'Builder', icon: 'i-lucide-user-round', placeholder: 'Enter your profile URL' },
] as const

const mode = ref<(typeof modes)[number]>(modes[0])
const urls = reactive({ Project: '', Builder: '' })
const { copied, copyFailed, copyPrompt } = useAgentPrompt()
const methodStyle = 'bg-catalog-card border-catalog-border hover:border-catalog-primary/40 active:bg-catalog-accent inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 font-semibold transition-colors'

function continueProject() {
  if (mode.value.name === 'Builder') return navigateTo({ path: '/submit', query: { type: 'builder', profileUrl: urls.Builder.trim() || undefined } })
  const projectUrl = urls.Project.trim()
  return navigateTo(projectUrl ? { path: '/submit', query: { projectUrl } } : '/submit')
}
</script>

<template>
  <div class="bp-submission bp-panel @container/submission border-catalog-border bg-catalog-hero relative flex min-w-0 flex-col justify-center overflow-hidden rounded-[28px] border px-3 py-5 @min-[325px]:px-4 @sm:px-6 @sm:pt-7">
    <div
      aria-hidden="true"
      class="text-catalog-brand/35 pointer-events-none absolute inset-y-0 right-0 w-1/2 [mask-image:linear-gradient(to_left,black,transparent)]"
      style="background-image:radial-gradient(currentColor 0.8px, transparent 0.8px);background-size:13px 13px"
    />
    <div class="relative">
      <h3 class="text-2xl leading-tight font-bold tracking-[-0.04em] @sm:text-[28px] @3xl:text-3xl">What are you building?</h3>
      <div role="group" aria-label="Submission type" class="relative mt-3 flex gap-5">
        <svg
          class="bp-paper-plane pointer-events-none absolute right-0 bottom-0 hidden w-[30%] max-w-36 text-catalog-brand @min-[310px]/submission:block"
          viewBox="0 0 144 64" fill="none" aria-hidden="true"
        >
          <path d="M3 51C36 61 66 28 50 25C29 21 46 70 94 35" stroke="currentColor" stroke-dasharray="3 5" stroke-linecap="round" stroke-width="1.5" />
          <g stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
            <path d="M83 26 135 6 116 52 104 34Z" fill="var(--card)" />
            <path d="M104 34 135 6 97 30 96 45Z" fill="var(--button)" />
            <path d="M96 45 104 34 108 40Z" fill="currentColor" />
            <path d="M104 34 116 52 135 6Z" fill="var(--highlight)" />
          </g>
          <path d="M72 6v10m-5-5h10m55 31v7m-3.5-3.5h7" stroke="currentColor" stroke-linecap="round" stroke-width="1.6" />
        </svg>
        <button
          v-for="option in modes"
          :key="option.name"
          type="button"
          :aria-pressed="mode.name === option.name"
          class="hover:text-catalog-primary active:text-catalog-accent-foreground inline-flex min-h-10 items-center gap-2 border-b-2 px-1.5 text-[15px] font-medium transition-colors"
          :class="mode.name === option.name ? 'text-catalog-primary border-catalog-primary' : 'border-transparent'"
          @click="mode = option"
        >
          <UIcon :name="option.icon" class="size-[18px]" aria-hidden="true" />
          {{ option.name }}
        </button>
      </div>

      <form
        novalidate
        class="bg-catalog-card border-catalog-input hover:border-catalog-primary/40 focus-within:border-catalog-ring focus-within:ring-catalog-ring/15 mt-4 flex h-12 items-center gap-1 rounded-[20px] border py-1 pr-1 pl-2 transition-colors focus-within:ring-3 @min-[325px]:gap-2 @min-[325px]:pr-1.5 @sm:gap-3 @sm:pl-4"
        @submit.prevent="continueProject"
      >
        <!-- Inline Lucide Link to avoid an icon API request. -->
        <svg class="text-catalog-muted-foreground size-4 shrink-0 @sm:size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <input
          v-model="urls[mode.name]"
          :aria-label="mode.placeholder"
          :placeholder="mode.placeholder"
          :maxlength="SUBMISSION_URL_MAX"
          type="url"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          class="placeholder:text-catalog-muted-foreground h-full min-w-0 flex-1 bg-transparent text-base outline-none! placeholder:text-xs @min-[325px]:placeholder:text-[13px] sm:text-[15px] @sm:placeholder:text-sm @md:placeholder:text-[15px]"
        >
        <button
          type="submit"
          class="bp-primary-action bg-catalog-primary text-catalog-primary-foreground hover:bg-catalog-primary/90 active:bg-catalog-primary/80 inline-flex h-9 shrink-0 items-center gap-1 rounded-[15px] px-2 text-xs font-semibold transition-colors @min-[325px]:px-2.5 @min-[325px]:text-[13px] @sm:px-3.5 @sm:text-sm"
        >
          Continue
          <UIcon name="i-lucide-arrow-right" class="size-4" aria-hidden="true" />
        </button>
      </form>

      <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <span class="text-catalog-muted-foreground">Or submit with</span>
        <div class="flex flex-wrap gap-2">
          <button type="button" :class="methodStyle" @click="copyPrompt">
            <UIcon :name="copied ? 'i-lucide-check' : 'i-lucide-copy'" class="size-3.5" aria-hidden="true" />
            <span aria-live="polite">{{ copied ? 'Copied' : 'Copy Prompt' }}</span>
          </button>
          <NuxtLink to="/mcp" external :class="methodStyle">MCP</NuxtLink>
          <button type="button" disabled :class="methodStyle" class="text-catalog-muted-foreground">
            <UIcon name="i-lucide-terminal" class="size-3.5" aria-hidden="true" />
            CLI
          </button>
        </div>
        <p v-if="copyFailed" role="status">Couldn't copy automatically. <NuxtLink to="/mcp" external class="underline">Copy from the MCP page</NuxtLink>.</p>
      </div>
      <nav aria-label="Submission policies" class="text-catalog-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5">
        <NuxtLink to="/terms" class="hover:text-catalog-foreground underline underline-offset-4">Terms of Service</NuxtLink>
        <NuxtLink to="/privacy" class="hover:text-catalog-foreground underline underline-offset-4">Privacy Policy</NuxtLink>
      </nav>
    </div>
  </div>
</template>
