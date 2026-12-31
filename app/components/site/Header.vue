<script setup lang="ts">
import { siteThemes, type SiteTheme } from '~~/shared/site-theme'

const route = useRoute()
const { desktopOpen, sidebarOpen, toggleSidebar, openSearch, setTheme, theme } = useSiteChrome()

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
  <header class="bp-site-header border-catalog-border bg-catalog-background/85 z-30 shrink-0 border-b backdrop-blur">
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
          class="bp-site-search border-catalog-border bg-catalog-secondary/60 hover:bg-catalog-secondary text-catalog-muted-foreground flex h-9 w-full items-center gap-2.5 rounded-md border pr-2 pl-3.5 text-left text-sm transition"
          @click="openSearch"
        >
          <UIcon name="i-lucide-search" class="size-4 shrink-0" aria-hidden="true" />
          <span class="text-catalog-muted-foreground min-w-0 flex-1 truncate">Search<span class="max-[379px]:hidden sm:max-md:hidden"> products</span>…</span>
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
