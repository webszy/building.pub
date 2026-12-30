<script setup lang="ts">
import { siteBrand } from '~~/shared/site'
</script>

<template>
  <NuxtLink class="block w-fit max-w-full" to="/" :aria-label="siteBrand.name">
    <!-- Geometry and type from logo-primary-without-slogan.svg. -->
    <svg viewBox="0 0 875 182" width="164" height="34" class="max-w-full" aria-hidden="true">
      <use :href="`${siteBrand.logoPath}#symbol-modular-b`" transform="translate(0 2) scale(.67)" />
      <text x="206" y="111" font-family="var(--font-catalog-sans)" font-size="85" font-weight="800" letter-spacing="-4.4"><tspan fill="var(--logo-ink)">building</tspan><tspan fill="var(--logo-brand)">.pub</tspan></text>
    </svg>
  </NuxtLink>
</template>
