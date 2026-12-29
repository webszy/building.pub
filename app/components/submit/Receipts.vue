<script setup lang="ts">
import type { Ticket } from '~/composables/useWebIntake'

defineProps<{ tickets: Ticket[] }>()
</script>

<template>
  <section class="mx-auto my-8 max-w-2xl space-y-5 rounded-[20px] border border-catalog-border bg-catalog-card p-5 sm:p-8">
    <h1 class="text-2xl font-bold tracking-tight">Received for review</h1>
    <p>Each request is reviewed separately. Nothing is published automatically.</p>
    <p v-if="tickets.some(t => t.code)" class="rounded-xl bg-catalog-accent p-4 text-sm">
      Save each ID and its matching private code now. Codes are shown only here.
      Anyone with a pair can follow up or withdraw that request. Lost codes cannot be recovered.
    </p>
    <article v-for="item in tickets" :key="item.id" class="space-y-2 border-t border-catalog-border pt-4 text-sm">
      <h2 class="font-semibold capitalize">{{ item.kind }} · Received</h2>
      <p>Submission ID</p>
      <code class="block select-all break-all">{{ item.id }}</code>
      <template v-if="item.code">
        <p>Private code</p>
        <code class="block select-all break-all">{{ item.code }}</code>
      </template>
    </article>
    <div class="flex flex-wrap gap-3">
      <UButton to="/submissions">Track submissions</UButton>
      <UButton variant="outline" to="/submit" external>Submit another</UButton>
    </div>
  </section>
</template>
