<script setup lang="ts">
import HomeHero from '~/components/home/HomeHero.vue'
import FeaturedBuilders from '~/components/home/FeaturedBuilders.vue'
import HomeStats from '~/components/home/HomeStats.vue'
import ProjectGrid from '~/components/home/ProjectGrid.vue'
import HomeScrollIndicator from '~/components/home/HomeScrollIndicator.vue'

const config = useRuntimeConfig()

useSeoMeta({
  title: 'building.pub',
  description: 'Discover independent projects, meet the people behind them, and explore what they’re building.',
})
useHead({
  titleTemplate: () => 'building.pub',
  link: [{ rel: 'canonical', href: new URL('/', config.public.siteUrl).href }],
})
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-10">
    <HomeHero />
    <FeaturedBuilders />
    <HomeStats />
    <ProjectGrid />
    <HomeScrollIndicator />
  </div>
</template>
