<script setup lang="ts">
import type { NuxtError } from '#app'
import { siteBrand } from '~~/shared/site'

const props = defineProps<{ error: NuxtError }>()
const is404 = computed(() => props.error?.statusCode === 404)

usePageSeo({
  title: is404.value ? 'Page not found | building.pub' : 'Something went wrong | building.pub',
  description: siteBrand.description,
  path: '/',
  robots: 'noindex, nofollow',
})
</script>

<template>
  <UApp>
    <AuthLoginModal />
    <NuxtLayout name="default">
      <div class="page-sheet py-8">
        <article class="card max-w-xl">
          <p class="text-catalog-muted-foreground text-sm">{{ siteBrand.name }}</p>
          <h1>{{ is404 ? 'Page not found' : 'Something went wrong' }}</h1>
          <p v-if="is404">That address is not a published page on building.pub.</p>
          <p v-else>The page could not be loaded. Try again in a moment.</p>
          <NuxtLink to="/" class="text-catalog-primary mt-2 inline-flex text-sm font-medium">Back to Home</NuxtLink>
        </article>
      </div>
    </NuxtLayout>
  </UApp>
</template>
