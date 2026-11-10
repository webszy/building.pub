<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const route = useRoute()
const order = computed(() => typeof route.query.order === 'string' ? route.query.order : '')
usePageMeta({ ...seo.pages.pricing, robots: () => order.value ? 'noindex, nofollow' : undefined })
</script>
<template>
  <div><h1 class="bp-title">Simple, flexible pricing.</h1><p class="bp-copy">One-time credit packs. Choose what works for you.</p><BillingPaymentStatus v-if="order" :key="order" :order="order" /><BillingPlans />  </div>
</template>
