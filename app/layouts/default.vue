<script setup lang="ts">
const route = useRoute()
const sidebarOpen = ref(false)

watch(() => route.fullPath, () => {
  sidebarOpen.value = false
})

useHead({
  link: [
    { key: 'stitch-font-preconnect', rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { key: 'stitch-font-gstatic', rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: 'anonymous' },
    { key: 'stitch-font-families', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap' },
    { key: 'stitch-font-icons', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap' },
  ],
})
</script>

<template>
  <div class="min-h-screen bg-stitch-surface-canvas font-stitch-body text-stitch-on-surface antialiased">
    <LayoutAppHeader :open="sidebarOpen" @toggle="sidebarOpen = !sidebarOpen" />
    <LayoutAppSidebar :open="sidebarOpen" @close="sidebarOpen = false" />
    <div class="min-w-0 lg:pl-[var(--stitch-sidebar)]">
      <main class="flex min-h-screen w-full min-w-0 flex-col justify-between bg-stitch-surface-canvas px-6 pt-[var(--stitch-header-height)] pb-10">
        <div class="w-full min-w-0 flex-1">
          <slot />
        </div>
        <LayoutAppFooter />
      </main>
    </div>
  </div>
</template>
