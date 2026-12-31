<script setup lang="ts">
import { siteThemes, type SiteTheme } from '~~/shared/site-theme'

const route = useRoute()
const { sidebarOpen, toggleSidebar, closeMobileSidebar, openSearch, setTheme, theme } = useSiteChrome()

function themeName(id: SiteTheme) {
  return id.charAt(0).toUpperCase() + id.slice(1)
}

const themeItems = computed(() => [
  { type: 'label' as const, label: 'Theme' },
  ...siteThemes.map(id => ({
    id,
    type: 'checkbox' as const,
    label: themeName(id),
    checked: theme.value === id,
    onSelect: () => setTheme(id),
  })),
])
</script>

<template>
  <header class="bp-site-header border-catalog-border bg-catalog-background/85 z-30 w-full shrink-0 border-b backdrop-blur">
    <div class="flex h-14 items-center gap-1 pr-3 sm:gap-3 sm:pr-6 lg:gap-4 lg:pr-8">
      <div class="flex min-w-0 items-center gap-2 pl-3 sm:shrink-0 sm:gap-3 sm:pl-6 lg:w-(--site-sidebar-width) lg:justify-between lg:pr-3">
        <SiteBrand class="min-w-0 max-sm:max-w-[124px]" @click="closeMobileSidebar" />
        <button
          type="button"
          aria-label="Toggle sidebar"
          aria-controls="app-sidebar"
          :aria-expanded="sidebarOpen"
          title="Toggle sidebar"
          class="hover:bg-catalog-secondary text-catalog-muted-foreground hover:text-catalog-foreground grid size-9 shrink-0 place-items-center rounded-md transition-colors"
          @click="toggleSidebar"
        >
          <UIcon name="i-lucide-panel-left" class="size-[18px]" aria-hidden="true" />
        </button>
      </div>
      <div class="ml-auto shrink-0 sm:ml-0 sm:max-w-md sm:min-w-0 sm:flex-1">
        <button
          type="button"
          aria-label="Search products…"
          class="bp-site-search border-catalog-border bg-catalog-secondary/60 hover:bg-catalog-secondary text-catalog-muted-foreground flex size-9 items-center justify-center gap-2.5 rounded-md border text-left text-sm transition sm:w-full sm:pr-2 sm:pl-3.5"
          @click="openSearch"
        >
          <UIcon name="i-lucide-search" class="size-4 shrink-0" aria-hidden="true" />
          <span class="hidden min-w-0 flex-1 truncate sm:block">Search<span class="max-md:hidden"> products</span>…</span>
          <kbd v-if="route.name !== 'directory'" class="border-catalog-border bg-catalog-card hidden shrink-0 rounded border px-1.5 py-0.5 font-catalog-sans text-[11px] sm:inline-block">⌘K</kbd>
        </button>
      </div>
      <div class="flex shrink-0 items-center gap-1 sm:ml-auto">
        <div class="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            class="text-catalog-muted-foreground hover:bg-catalog-accent hover:text-catalog-accent-foreground inline-flex size-8 items-center justify-center rounded-md transition-colors"
            aria-label="Switch language"
          >
            <UIcon name="i-lucide-languages" class="size-4" aria-hidden="true" />
          </button>
        </div>
        <UDropdownMenu
          :items="themeItems"
          :modal="false"
          :content="{ align: 'end', collisionPadding: 12, loop: true }"
          :ui="{
            content: 'w-48 max-w-[calc(100vw-1.5rem)] rounded-[16px] shadow-md motion-reduce:animate-none',
            group: 'p-1.5',
            label: 'px-3 py-2 text-xs text-muted',
            item: 'min-h-11 items-center gap-3 rounded-[10px] px-3 before:rounded-[10px] data-[state=checked]:bg-catalog-accent data-[state=checked]:font-semibold data-highlighted:ring-1 data-highlighted:ring-inset data-highlighted:ring-catalog-ring sm:min-h-9',
            itemTrailingIcon: 'text-catalog-primary',
          }"
        >
          <button
            type="button"
            class="hover:bg-catalog-muted inline-flex size-11 items-center justify-center gap-2 rounded-full text-[13px] font-medium transition-colors sm:h-9 sm:w-28 sm:border sm:border-catalog-border sm:bg-catalog-card"
            :aria-label="`Theme: ${themeName(theme)}`"
          >
            <span class="theme-swatch" aria-hidden="true" />
            <span class="hidden w-11 text-left sm:block"><ClientOnly>{{ themeName(theme) }}</ClientOnly></span>
            <UIcon name="i-lucide-chevron-down" class="text-catalog-muted-foreground hidden size-3.5 sm:block" aria-hidden="true" />
          </button>
          <template #item-leading="{ item }">
            <span v-if="'id' in item" class="theme-swatch" :data-theme="item.id" aria-hidden="true" />
          </template>
        </UDropdownMenu>
        <AuthActions v-if="route.path !== '/login'" />
      </div>
    </div>
  </header>
</template>
