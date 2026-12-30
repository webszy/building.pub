<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.refundPolicy)
</script>
<template>
  <UiPolicyDocument page="/refund-policy">
    <p>At launch, building.pub is free to browse. We do not charge for submitting a project, recommending a builder, claiming a listing or requesting a correction or removal. These activities create no payment to refund.</p>

    <h2>Unexpected charges</h2>
    <p>If you see a charge that appears to be from building.pub, email <a href="mailto:support@building.pub">support@building.pub</a> with the date, amount, currency and the merchant name shown on your statement. Leave out card numbers, passwords and verification codes.</p>

    <h2>Purchases on other sites</h2>
    <p>If you bought something from a project you found here, contact the seller or payment provider identified on your receipt. The seller handles that purchase under its own terms and applicable law.</p>
    <p>We will publish the applicable payment and refund terms before offering any paid features. This policy does not limit your statutory rights.</p>
  </UiPolicyDocument>
</template>
