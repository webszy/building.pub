<script setup lang="ts">
import { preferences, saveConsent, withdrawalFailed } from '~/utils/site-ads'
import { siteBrand } from '~~/shared/site'

const { ads } = useRuntimeConfig().public
const analyticsLabel = ads.enabled && ads.ga4?.enabled && ads.ga4.measurementId ? 'Allow site analytics and Google Analytics' : 'Allow site analytics'
const advertising = ads.enabled && (ads.xPixel?.enabled || ads.capiEnabled) && !!ads.xPixel?.pixelId
const temporary = ref(false)

function updateConsent(key: 'analytics' | 'advertising', value: boolean | 'indeterminate') {
  temporary.value = !saveConsent({ ...preferences.value, [key]: value === true })
}

const links = [
  { label: 'Directory', to: '/directory' },
  { label: 'MCP & API', to: '/mcp' },
  { label: 'Our Vision', to: '/our-vision' },
]

const legalLinks = [
  { label: 'Privacy policy', to: '/privacy' },
  { label: 'Terms of service', to: '/terms' },
  { label: 'Refund policy', to: '/refund-policy' },
]

const linkClass = 'text-catalog-muted-foreground hover:text-catalog-foreground focus-visible:ring-catalog-ring rounded-sm leading-relaxed transition-colors outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2'
</script>

<template>
  <footer class="bg-catalog-muted/20 border-catalog-border mt-12 border-t">
    <div class="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8">
      <p class="text-catalog-foreground text-lg font-semibold tracking-tight">{{ siteBrand.name }}</p>
      <p class="text-catalog-foreground font-catalog-serif mt-3 text-3xl leading-snug tracking-tight text-balance italic sm:text-4xl">
        {{ siteBrand.slogan }}
      </p>
      <nav class="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Footer">
        <NuxtLink v-for="link in links" :key="link.to" :to="link.to" :class="linkClass">{{ link.label }}</NuxtLink>
      </nav>
      <ClientOnly>
        <details class="mt-4 text-sm text-catalog-muted-foreground">
          <summary class="w-fit cursor-pointer rounded-sm py-2 focus-visible:ring-2">Privacy choices</summary>
          <div class="grid max-w-xl gap-3 py-2">
            <p>Optional analytics use a short-lived tab session to measure discovery, visits and website clicks. You can change either choice here at any time.</p>
            <UCheckbox
              :model-value="preferences.analytics"
              :label="analyticsLabel"
              @update:model-value="updateConsent('analytics', $event)"
            />
            <UCheckbox
              v-if="advertising"
              :model-value="preferences.advertising"
              label="Allow X advertising and conversion tracking"
              @update:model-value="updateConsent('advertising', $event)"
            />
            <p v-if="withdrawalFailed" role="alert">
              Tracking is off here. We could not confirm removal of earlier checkout attribution on the server.
            </p>
            <p v-if="temporary" role="status">Your browser could not save these choices. They apply to this page only.</p>
          </div>
        </details>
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
