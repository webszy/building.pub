<script setup lang="ts">
import { siteBrand } from '~~/shared/site'

const links = [
  { label: 'Directory', to: '/directory' },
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
