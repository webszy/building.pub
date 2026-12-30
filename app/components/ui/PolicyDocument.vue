<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { policyTitles } from '~~/shared/policies'

const props = defineProps<{ page: keyof typeof policyTitles }>()
defineSlots<{ default(): unknown }>()

// The site scrolls inside the layout. A deep link can arrive before the page
// exists, so position its heading after the layout resets its scroll container.
onMounted(() => {
  const route = useRoute()
  watch(() => route.hash, (hash, _, onCleanup) => {
    if (route.path !== props.page || !hash) return
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView())
    onCleanup(() => cancelAnimationFrame(frame))
  }, { immediate: true, flush: 'post' })
})
</script>

<template>
  <article class="text-catalog-foreground mx-auto max-w-[45rem] pb-12 wrap-anywhere">
    <nav aria-label="Policies" class="border-catalog-border flex flex-wrap gap-x-5 gap-y-2 border-b pb-4 text-sm">
      <NuxtLink
        v-for="(title, path) in policyTitles" :key="path" :to="path"
        :class="path === page ? 'font-semibold underline underline-offset-4' : 'text-catalog-muted-foreground hover:underline'"
      >
        {{ title }}
      </NuxtLink>
    </nav>
    <header class="mb-6 mt-8">
      <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">{{ policyTitles[page] }}</h1>
      <p class="text-catalog-muted-foreground mt-3 text-sm">Effective on the day building.pub opens to the public.</p>
    </header>
    <div class="policy-copy text-[15px] leading-7 sm:text-base sm:leading-7">
      <slot />
    </div>
  </article>
</template>

<style scoped>
.policy-copy :deep(h2) {
  margin-top: 2.25rem;
  scroll-margin-top: 1.5rem;
  font-size: 1.25rem;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.policy-copy :deep(p + p),
.policy-copy :deep(h2 + p),
.policy-copy :deep(ul) {
  margin-top: 0.75rem;
}
.policy-copy :deep(ul) {
  padding-inline-start: 1.25rem;
  list-style: disc;
}
.policy-copy :deep(li + li) {
  margin-top: 0.5rem;
}
.policy-copy :deep(a) {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.policy-copy :deep(a:hover) {
  color: var(--primary);
}
</style>
