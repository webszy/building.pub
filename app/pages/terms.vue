<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.terms)
</script>

<template>
  <article class="mx-auto max-w-2xl space-y-5 py-8 leading-relaxed">
    <h1 class="text-3xl font-bold">Submission terms during testing</h1>
    <p>Submit accurate public information you have permission to share. Keep private evidence in the review fields. Projects need a public link.</p>
    <p>Editors review submissions, corrections, credits and removals separately. A listing or credit does not grant account access, ownership or guaranteed placement.</p>
    <p>Track pending requests in <NuxtLink class="underline" to="/submissions">My submissions</NuxtLink>. Use the listing to request a correction or removal. Final operator details and terms are pending before launch.</p>
  </article>
</template>
