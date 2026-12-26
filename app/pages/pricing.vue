<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

// Existing checkout sessions still return to /pricing?order=…
definePageMeta({
  middleware: (to) => {
    if (typeof to.query.order !== 'string' || !to.query.order.trim()) {
      return navigateTo('/', { replace: true })
    }
  },
})

const route = useRoute()
const order = computed(() => typeof route.query.order === 'string' ? route.query.order : '')
usePageMeta(seo.pages.paymentStatus)
</script>

<template>
  <div>
    <h1 class="bp-title">Payment status</h1>
    <BillingPaymentStatus :key="order" :order="order" />
  </div>
</template>
