<script setup lang="ts">
import { consentOpen, consentRecord, preferences, saveConsent, temporaryConsent, withdrawalFailed } from '~/utils/site-ads'
import { consentOptions } from '~~/shared/consent'
import { siteBrand } from '~~/shared/site'
import { policyTitles } from '~~/shared/policies'

const { ads } = useRuntimeConfig().public
const { google, advertising } = consentOptions(ads)
const optionalSummary = [
  google ? 'Optional analytics, including Google Analytics, measure visits and clicks.' : 'Optional analytics measure visits and clicks.',
  advertising && 'With permission, we share activity with X to measure ads.',
].filter(Boolean).join(' ')
const customizing = ref(false)
const draft = ref({ ...preferences.value })
const trigger = ref<HTMLButtonElement>()
const card = ref<{ $el: HTMLElement }>()
const cardHeight = ref(0)
const heading = ref<HTMLHeadingElement>()
const delayElapsed = ref(false)
const visible = computed(() => consentOpen.value && (delayElapsed.value || customizing.value))
let timer: ReturnType<typeof setTimeout> | undefined
let openedFromFooter = false
const savedDate = computed(() => consentRecord.value
  ? new Date(consentRecord.value.savedAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
  : '')
const toast = useToast()

// Consent is restored by the analytics plugin immediately. Only presentation waits.
onMounted(() => {
  if (consentOpen.value) timer = setTimeout(() => { delayElapsed.value = true }, 3000)
  else delayElapsed.value = true
})

onBeforeUnmount(() => clearTimeout(timer))

async function manage(fromFooter = false) {
  openedFromFooter = fromFooter
  if (!customizing.value) draft.value = { ...preferences.value }
  customizing.value = true
  consentOpen.value = true
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}

function dismiss() {
  consentOpen.value = false
}

watch(visible, (open) => {
  if (open) return
  if (openedFromFooter && card.value?.$el.contains(document.activeElement)) {
    trigger.value?.focus({ preventScroll: true })
  }
  openedFromFooter = false
  customizing.value = false
})

watch(card, (panel, _, onCleanup) => {
  if (!panel) return
  // Let the last footer links scroll above the card, even with both categories open.
  const observer = new ResizeObserver(() => { cardHeight.value = panel.$el.offsetHeight })
  observer.observe(panel.$el)
  // Let focused inputs, menus and other dialogs handle their own Escape key.
  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.defaultPrevented && event.target === document.body) dismiss()
  }
  window.addEventListener('keydown', onKeydown)
  onCleanup(() => {
    observer.disconnect()
    cardHeight.value = 0
    window.removeEventListener('keydown', onKeydown)
  })
})

function choose(analytics: boolean, adsAllowed: boolean) {
  if (!saveConsent({ analytics, advertising: adsAllowed })) {
    toast.add({ title: 'Choices applied for this visit only', description: 'Your browser could not save your privacy choices.' })
  }
}

const links = [
  { label: 'Directory', to: '/directory' },
  { label: 'MCP & API', to: '/mcp' },
  { label: 'Our Vision', to: '/our-vision' },
]

const legalLinks = [
  ...Object.entries(policyTitles).map(([to, label]) => ({ to, label })),
  { label: 'Privacy requests', to: '/privacy#requests' },
]

const linkClass = 'text-catalog-muted-foreground hover:text-catalog-foreground focus-visible:ring-catalog-ring rounded-sm leading-relaxed transition-colors outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2'
</script>

<template>
  <footer
    class="bg-catalog-muted/20 border-catalog-border mt-12 border-t"
    :style="cardHeight ? { paddingBottom: `calc(${cardHeight}px + max(1.5rem, env(safe-area-inset-bottom)))` } : undefined"
  >
    <div class="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8">
      <SiteBrand />
      <p class="text-catalog-foreground font-catalog-serif mt-3 text-3xl leading-snug tracking-tight text-balance italic sm:text-4xl">
        {{ siteBrand.slogan }}
      </p>
      <nav class="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Footer">
        <NuxtLink v-for="link in links" :key="link.to" :to="link.to" :class="linkClass">{{ link.label }}</NuxtLink>
        <a href="mailto:support@building.pub" :class="linkClass">Contact support</a>
      </nav>
      <ClientOnly>
        <div class="text-catalog-muted-foreground mt-4 max-w-xl text-sm">
          <button
            ref="trigger"
            type="button"
            :aria-expanded="visible && customizing"
            :aria-controls="visible ? 'cookie-choices' : undefined"
            :class="linkClass"
            class="inline-flex items-center gap-2 py-2"
            @click="manage(true)"
          >
            <UIcon name="i-lucide-sliders-horizontal" class="size-4" aria-hidden="true" />
            Privacy choices
          </button>
          <UCard
            v-if="visible"
            id="cookie-choices"
            ref="card"
            as="section"
            aria-labelledby="cookie-title"
            class="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 max-h-[calc(100dvh-2rem-env(safe-area-inset-bottom))] overflow-y-auto rounded-2xl shadow-lg sm:right-6 sm:bottom-6 sm:left-auto sm:max-h-[calc(100dvh-3rem)] sm:w-80"
            :ui="{ body: 'p-4 sm:p-4' }"
            @keydown.esc.stop="dismiss"
          >
            <div class="flex items-center gap-2.5">
              <span class="bg-catalog-primary text-catalog-primary-foreground grid size-8 shrink-0 place-items-center rounded-full">
                <UIcon name="i-lucide-cookie" class="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="cookie-title" ref="heading" tabindex="-1" class="text-catalog-foreground grow text-[15px] font-semibold tracking-tight outline-none">
                {{ customizing ? 'Cookie preferences' : 'Cookie choices' }}
              </h2>
              <UButton
                icon="i-lucide-x"
                color="neutral"
                variant="ghost"
                aria-label="Close cookie preferences"
                class="text-catalog-muted-foreground -mr-1 size-8 shrink-0 justify-center rounded-full"
                @click="dismiss"
              />
            </div>

            <p class="mt-2 text-[13px] leading-5 text-pretty">
              Essential cookies keep the site running.
              {{ customizing ? '' : optionalSummary }}
              <NuxtLink to="/privacy" class="text-catalog-primary whitespace-nowrap underline underline-offset-2" @click="dismiss">Privacy Policy</NuxtLink>
            </p>
            <div v-if="customizing" class="divide-catalog-border border-catalog-border mt-3 divide-y border-y">
              <USwitch
                v-model="draft.analytics"
                :label="google ? 'Site analytics and Google Analytics' : 'Site analytics'"
                description="Measure visits, project views and clicks."
                class="py-3"
              />
              <USwitch
                v-if="advertising"
                v-model="draft.advertising"
                label="X advertising"
                description="Share activity with X to measure ad performance."
                class="py-3"
              />
            </div>
            <p v-if="temporaryConsent" class="mt-2 text-xs">Your choices apply to this visit only.</p>
            <p v-else-if="consentRecord" class="mt-2 text-xs">Saved {{ savedDate }} · Policy v{{ consentRecord.policyVersion }}</p>

            <div class="mt-4 grid grid-cols-2 gap-2">
              <UButton color="neutral" variant="outline" block class="min-h-10 rounded-xl px-2 text-[13px] font-semibold" @click="choose(false, false)">
                Reject optional
              </UButton>
              <UButton :color="customizing ? 'neutral' : 'primary'" :variant="customizing ? 'outline' : 'solid'" block class="min-h-10 rounded-xl px-2 text-[13px] font-semibold" @click="choose(true, advertising)">
                Accept all
              </UButton>
              <UButton v-if="customizing" block class="col-span-2 min-h-10 rounded-xl font-semibold" @click="choose(draft.analytics, draft.advertising)">
                Save choices
              </UButton>
              <UButton v-else color="neutral" variant="ghost" icon="i-lucide-sliders-horizontal" block class="text-catalog-primary col-span-2 -mb-1 min-h-9 rounded-xl text-[13px]" @click="manage()">
                Manage preferences
              </UButton>
            </div>
          </UCard>
          <p v-if="withdrawalFailed" role="alert">
            Tracking is off here. We could not confirm removal of earlier checkout attribution on the server.
          </p>
          <p v-if="temporaryConsent" role="status">Your browser could not save these choices. They apply to this visit only.</p>
        </div>
      </ClientOnly>
    </div>
    <div class="border-catalog-border border-t">
      <div class="text-catalog-muted-foreground mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 pt-4 pb-9 text-xs sm:px-6 sm:py-5 lg:px-8">
        <span>© {{ new Date().getFullYear() }} {{ siteBrand.name }}. All rights reserved.</span>
        <nav class="ml-auto flex flex-wrap justify-end gap-x-4 sm:gap-x-5" aria-label="Legal">
          <NuxtLink
            v-for="link in legalLinks"
            :key="link.to"
            :to="link.to"
            :class="linkClass"
            class="inline-flex min-h-9 items-center whitespace-nowrap sm:min-h-6"
          >
            {{ link.label }}
          </NuxtLink>
        </nav>
      </div>
    </div>
  </footer>
</template>
