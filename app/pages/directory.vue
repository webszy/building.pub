<script setup lang="ts">
import ProjectDirectory from '~/components/directory/ProjectDirectory.vue'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.directory)
</script>

<template>
  <ProjectDirectory />
</template>
