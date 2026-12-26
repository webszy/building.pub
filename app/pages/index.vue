<script setup lang="ts">
import HomeHero from '~/components/home/HomeHero.vue'
import FeaturedBuilders from '~/components/home/FeaturedBuilders.vue'
import HomeStats from '~/components/home/HomeStats.vue'
import ProjectGrid from '~/components/home/ProjectGrid.vue'
import HomeScrollIndicator from '~/components/home/HomeScrollIndicator.vue'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.home)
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
