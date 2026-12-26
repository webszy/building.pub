<script setup lang="ts">
import { categoryLabel, directoryProducts } from '~~/shared/directory-products'

definePageMeta({ layout: 'discovery', key: route => route.path })
const route = useRoute()
const tool = directoryProducts.find(item => item.slug === route.params.slug)
if (!tool) throw createError({ statusCode: 404, statusMessage: 'Tool not found' })

usePageSeo({
  title: `${tool.name} | building.pub`,
  description: tool.description,
  path: `/tools/${tool.slug}`,
})
</script>

<template>
  <article class="page-sheet mx-auto max-w-3xl px-6 py-12">
    <NuxtLink to="/products" class="text-catalog-primary">All products</NuxtLink>
    <div class="card mt-6">
      <img v-if="tool.logo" :src="tool.logo" alt="" class="mb-4 size-16 rounded-xl">
      <h1>{{ tool.name }}</h1>
      <p>{{ tool.description }}</p>
      <NuxtLink :to="{ path: '/products', query: { category: tool.category } }" class="text-catalog-primary">
        {{ categoryLabel(tool.category) }}
      </NuxtLink>
    </div>
  </article>
  <SiteFooter />
</template>
