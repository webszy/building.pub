<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

definePageMeta({ layout: 'auth' })

const configured = useRuntimeConfig().public.clerkConfigured

usePageMeta(seo.pages.login)
</script>

<template>
  <section class="flex flex-col gap-8">
    <header class="flex flex-col gap-3 text-center">
      <p class="text-stitch-label-sm font-semibold tracking-[0.14em] text-stitch-accent-warm-deep uppercase">
        Welcome back
      </p>
      <h1 class="font-stitch-headline text-[28px] leading-9 font-semibold tracking-tight text-stitch-on-surface sm:text-[32px] sm:leading-10">
        Welcome back to building.pub
      </h1>
      <p class="text-stitch-body-lg text-stitch-text-muted">
        Sign in to continue building and sharing.
      </p>
    </header>

    <AuthLoginPanel v-if="configured" destination="/" />
    <p v-else class="text-stitch-body-sm leading-6 text-stitch-on-surface" role="status">
      Clerk is not configured. Add NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY and NUXT_CLERK_SECRET_KEY, then restart the dev server.
    </p>
  </section>
</template>
