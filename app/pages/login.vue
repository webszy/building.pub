<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const configured = useRuntimeConfig().public.clerkConfigured

usePageMeta(seo.pages.login)
</script>

<template>
  <section class="mx-auto flex w-full max-w-[420px] flex-col gap-8 py-8 sm:py-16">
    <header class="flex flex-col gap-3 text-center">
      <p class="text-[11px] font-semibold tracking-[0.14em] text-catalog-primary uppercase">
        Welcome back
      </p>
      <h1 class="text-[28px] leading-9 font-semibold tracking-tight text-catalog-foreground sm:text-[32px] sm:leading-10">
        Welcome back to building.pub
      </h1>
      <p class="text-base text-catalog-muted-foreground">
        Sign in to continue building and sharing.
      </p>
    </header>

    <AuthLoginPanel v-if="configured" destination="/" />
    <p v-else class="text-[13px] leading-6 text-catalog-foreground" role="status">
      Clerk is not configured. Add NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY and NUXT_CLERK_SECRET_KEY, then restart the dev server.
    </p>
  </section>
</template>
