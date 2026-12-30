<script setup lang="ts">
import { consentOpen, consentRecord, preferences, saveConsent, temporaryConsent, withdrawalFailed } from '~/utils/site-ads'
import { consentOptions } from '~~/shared/consent'
import { siteBrand } from '~~/shared/site'
import { policyTitles } from '~~/shared/policies'

const { ads } = useRuntimeConfig().public
const { google, advertising } = consentOptions(ads)
const customizing = ref(false)
const draft = ref({ ...preferences.value })
const trigger = ref<HTMLButtonElement>()
let openedFromFooter = false
const savedDate = computed(() => consentRecord.value
  ? new Date(consentRecord.value.savedAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
  : '')
const toast = useToast()

function openChoices() {
  openedFromFooter = true
  consentOpen.value = true
}

function restoreFocus(event: Event) {
  // Auto-opening on first visit must not scroll the page down to the footer.
  event.preventDefault()
  if (openedFromFooter) trigger.value?.focus({ preventScroll: true })
  openedFromFooter = false
}

watch(consentOpen, (open) => {
  if (!open) return
  customizing.value = !!consentRecord.value
  draft.value = { ...preferences.value }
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
  <footer class="bg-catalog-muted/20 border-catalog-border mt-12 border-t">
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
            aria-haspopup="dialog"
            :class="linkClass"
            class="inline-flex items-center gap-2 py-2"
            @click="openChoices"
          >
            <UIcon name="i-lucide-sliders-horizontal" class="size-4" aria-hidden="true" />
            Privacy choices
          </button>
          <UModal
            v-model:open="consentOpen"
            title="Cookie preferences"
            description="Essential cookies keep you signed in and help protect the site. You can change your optional settings anytime in Privacy choices."
            :content="{ onCloseAutoFocus: restoreFocus }"
            :ui="{ wrapper: 'pe-7', title: 'text-xl', description: 'leading-relaxed', footer: 'grid grid-cols-2 gap-2' }"
          >
            <template #body>
              <div class="space-y-4 text-sm leading-relaxed">
                <div v-if="customizing" class="divide-default divide-y">
                  <USwitch
                    v-model="draft.analytics"
                    :label="google ? 'Site analytics and Google Analytics' : 'Site analytics'"
                    description="Measure visits, project views and clicks to improve discovery."
                    class="pb-4 last:pb-0"
                  />
                  <USwitch
                    v-if="advertising"
                    v-model="draft.advertising"
                    label="X advertising"
                    description="Share eligible visits and actions with X to measure ad performance."
                    class="pt-4"
                  />
                </div>
                <p v-else>
                  Optional analytics help us understand visits and clicks. <template v-if="google">This includes Google Analytics. </template>
                  <template v-if="advertising">Optional advertising shares eligible activity with X to measure ad performance.</template>
                </p>
                <p v-if="!consentRecord" class="text-muted text-xs">
                  Current defaults: analytics {{ preferences.analytics ? 'on' : 'off' }}<template v-if="advertising">, advertising {{ preferences.advertising ? 'on' : 'off' }}</template>. Closing keeps these settings for this visit.
                </p>
                <p v-else-if="temporaryConsent" class="text-muted text-xs">Your choices apply to this visit only.</p>
                <p v-else class="text-muted text-xs">Last saved on this browser · {{ savedDate }} · Policy v{{ consentRecord.policyVersion }}</p>
                <NuxtLink to="/privacy" class="text-highlighted underline underline-offset-4" @click="consentOpen = false">Privacy Policy</NuxtLink>
              </div>
            </template>
            <template #footer>
              <UButton color="neutral" variant="outline" block @click="choose(false, false)">Reject all</UButton>
              <UButton color="neutral" variant="outline" block @click="choose(true, advertising)">Accept all</UButton>
              <UButton v-if="customizing" class="col-span-2" block @click="choose(draft.analytics, draft.advertising)">Save choices</UButton>
              <UButton v-else color="neutral" variant="ghost" class="col-span-2" block @click="customizing = true">Customize</UButton>
            </template>
          </UModal>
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
