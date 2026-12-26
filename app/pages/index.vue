<script setup lang="ts">
import { absoluteSiteUrl, siteBrand, sitePages } from '~~/shared/site'

usePageSeo({
  title: sitePages.home.title,
  description: sitePages.home.description,
  path: sitePages.home.path,
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: siteBrand.name,
    description: sitePages.home.description,
    url: absoluteSiteUrl(sitePages.home.path),
    isPartOf: { '@type': 'WebSite', name: siteBrand.name, url: siteBrand.canonicalOrigin },
  },
})
</script>

<template>
  <HomeDirectory />
</template>
