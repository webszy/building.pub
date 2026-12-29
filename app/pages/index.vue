<script setup lang="ts">
import { sitePages } from '~~/shared/site'
import { homeGraph } from '~~/shared/geo'

usePageSeo(sitePages.home)
usePublicGraph(homeGraph)
</script>

<template>
  <HomeDirectory />
</template>
