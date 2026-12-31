<script setup lang="ts">
const route = useRoute()
const scrollEl = ref<HTMLElement | null>(null)
const { searchOpen, closeSearch, bindTheme, mobileOpen } = useSiteChrome()
bindTheme()

watch(() => route.path, async () => {
  closeSearch()
  await nextTick()
  scrollEl.value?.scrollTo({ top: 0 })
})

function onKeydown(event: KeyboardEvent) {
  // The directory reserves this shortcut for its project filter.
  if (route.name !== 'directory' && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchOpen.value = true
  }
  if (event.key === 'Escape') closeSearch()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  closeSearch()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="discovery-shell bg-(--bp-page-bg) text-catalog-foreground flex h-dvh flex-col overflow-hidden">
    <SiteHeader />
    <div class="relative isolate flex min-h-0 flex-1">
      <SiteSidebar />
      <div class="site-content flex min-w-0 flex-1 flex-col" :inert="mobileOpen">
        <div ref="scrollEl" class="min-h-0 flex-1 overflow-y-auto" :class="{ 'login-scroll': route.path === '/login' }">
          <div class="flex min-h-full flex-col">
            <main class="w-full min-w-0 grow pt-6 sm:pt-8">
              <slot />
            </main>
            <SiteFooter />
          </div>
        </div>
      </div>
    </div>
    <SiteSearchDialog />
  </div>
</template>

<style scoped>
.discovery-shell {
  --site-sidebar-width: 240px;
}

.site-content {
  container-type: inline-size;
  --page-width: 1320px;
  --page-inset: 0.5rem;
}

@media (min-width: 40rem) {
  .site-content {
    --page-inset: 0.75rem;
  }
}

@media (min-width: 64rem) {
  .site-content {
    /* Half the original padding plus half the centered page's left margin. */
    --page-inset: calc(1rem + max(0px, 100cqi - var(--page-width)) / 4);
  }
}

.site-content main {
  padding-inline: var(--page-inset) calc(2 * var(--page-inset));
}

.login-scroll {
  scrollbar-gutter: stable both-edges;
}

.login-scroll main {
  padding-inline: max(1rem, var(--page-inset));
}
</style>
