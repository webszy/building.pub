<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.privacy)
</script>

<template>
  <article class="mx-auto max-w-2xl space-y-5 py-8 leading-relaxed">
    <h1 class="text-3xl font-bold">Privacy during testing</h1>
    <p>We publish reviewed project and builder details. Reviewers can see submitted evidence, optional contact details and replies. Keep your private receipt codes safe. We store their digests and cannot recover lost codes.</p>
    <p>For a one-time publication notice, we use the address provided on the review page. If none was provided, we may use a project's public business email after an administrator verifies its source. Only authorized administrators and the email delivery service can access the stored addresses. We never publish them, use them for marketing, or treat them as proof of ownership.</p>
    <p>This tab can keep public draft fields. Use Clear draft to remove them. Signed-in requests use your local account and Clerk session. We limit requests to protect the service.</p>
    <p>Site analytics are off by default. If you opt in, a random 30-minute tab session links impressions, page visits and clicks. We use a digest on the server. Reports cover up to 30 days and older activity is removed on subsequent analytics operations.</p>
    <p>Where enabled, Google Analytics uses the analytics choice. X advertising has a separate choice. Change these settings in Privacy choices below. Turning tracking off clears the local measurement session.</p>
    <p>Request corrections or removal on the public listing. Account deletion, contact details and final retention terms are pending before launch.</p>
  </article>
</template>
