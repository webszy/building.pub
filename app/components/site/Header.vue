<script setup lang="ts">
const route = useRoute()
const { desktopOpen, sidebarOpen, toggleSidebar, openSearch, toggleTheme, theme } = useSiteChrome()
</script>

<template>
  <header class="border-catalog-border bg-catalog-background/85 z-30 shrink-0 border-b backdrop-blur">
    <div
      class="flex h-14 items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:pr-8"
      :class="desktopOpen ? 'lg:pl-0' : 'lg:pl-8'"
    >
      <!-- With the sidebar expanded, offset the toggle by its width plus the desktop gap. -->
      <button
        type="button"
        aria-label="Toggle sidebar"
        aria-controls="app-sidebar"
        :aria-expanded="sidebarOpen"
        title="Toggle sidebar"
        class="hover:bg-catalog-secondary text-catalog-muted-foreground hover:text-catalog-foreground -ml-1.5 grid size-9 shrink-0 place-items-center rounded-md transition-colors"
        :class="{ 'lg:-ml-12': desktopOpen }"
        @click="toggleSidebar"
      >
        <UIcon name="i-lucide-panel-left" class="size-[18px]" aria-hidden="true" />
      </button>
      <div class="hidden shrink-0 sm:block" :class="{ 'lg:hidden': desktopOpen }">
        <SiteBrand />
      </div>
      <div class="max-w-md min-w-0 flex-1" :class="{ 'lg:ml-(--page-inset)': desktopOpen }">
        <button
          type="button"
          aria-label="Search products…"
          class="border-catalog-border bg-catalog-secondary/60 hover:bg-catalog-secondary text-catalog-muted-foreground flex h-9 w-full items-center gap-2.5 rounded-md border pr-2 pl-3.5 text-left text-sm transition"
          @click="openSearch"
        >
          <UIcon name="i-lucide-search" class="size-4 shrink-0" aria-hidden="true" />
          <span class="text-catalog-muted-foreground/80 min-w-0 flex-1 truncate">Search products…</span>
          <kbd v-if="route.name !== 'directory'" class="border-catalog-border bg-catalog-card hidden shrink-0 rounded border px-1.5 py-0.5 font-catalog-sans text-[11px] sm:inline-block">⌘K</kbd>
        </button>
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-1">
        <div class="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            class="text-catalog-muted-foreground hover:bg-catalog-accent hover:text-catalog-accent-foreground inline-flex size-8 items-center justify-center rounded-md transition-colors"
            aria-label="Switch language"
          >
            <UIcon name="i-lucide-languages" class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="text-catalog-muted-foreground hover:bg-catalog-muted hover:text-catalog-foreground inline-flex size-8 items-center justify-center rounded-lg transition-colors"
            aria-label="Toggle theme"
            @click="toggleTheme"
          >
            <UIcon :name="theme === 'dark' ? 'i-lucide-moon' : 'i-lucide-sun'" class="size-4" aria-hidden="true" />
          </button>
        </div>
        <AuthActions v-if="route.path !== '/login'" />
      </div>
    </div>
  </header>
</template>
