<script setup lang="ts">
const route = useRoute()
const { desktopOpen, mobileOpen, sidebarOpen, isDesktop, closeMobileSidebar } = useSiteChrome()
const owner = useApplicant()
const mounted = ref(false)
const signedIn = computed(() => mounted.value && !!owner.value && owner.value !== 'guest')

const sections = computed(() => [
  {
    label: 'Discover',
    items: [
      { label: 'Home', to: '/', icon: 'i-lucide-house' },
      { label: 'Discover', to: '/discover', icon: 'i-lucide-compass' },
      { label: 'Directory', to: '/directory', icon: 'i-lucide-grid-2x2' },
      { label: 'Builders', to: '/builders', icon: 'i-lucide-users' },
    ],
  },
  {
    label: 'Submissions',
    items: [
      { label: 'MCP & API', to: '/mcp', icon: 'i-lucide-code-xml' },
      ...(signedIn.value ? [] : [
        { label: 'Track submission', to: '/submissions', icon: 'i-lucide-inbox' },
      ]),
    ],
  },
  ...(signedIn.value ? [{
    label: 'Workspace',
    items: [
      { label: 'My listings', to: '/manage', icon: 'i-lucide-panels-top-left' },
      { label: 'My submissions', to: '/submissions', icon: 'i-lucide-inbox' },
    ],
  }] : []),
  {
    label: 'Topics & Stacks',
    items: [
      { label: 'AI & Agents', icon: 'i-lucide-bot' },
      { label: 'Developer Tools', icon: 'i-lucide-square-terminal' },
      { label: 'Web Apps', icon: 'i-lucide-panels-right-bottom' },
      { label: 'Mobile Apps', icon: 'i-lucide-smartphone' },
      { label: 'Design', icon: 'i-lucide-pencil-line' },
      { label: 'Open Source', icon: 'i-lucide-square-code' },
    ],
  },
])

const activePath = computed(() => {
  const path = route.path.replace(/\/$/, '') || '/'
  if (path.startsWith('/builder/')) return '/builders'
  if (path.startsWith('/product/')) return '/directory'
  if (path.startsWith('/manage/')) return '/manage'
  return path
})

const itemClass = 'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition'
const activeClass = 'bp-nav-active bg-catalog-sidebar-accent text-catalog-sidebar-accent-foreground'
const idleClass = 'text-catalog-sidebar-foreground hover:bg-catalog-sidebar-accent/60 hover:text-catalog-sidebar-foreground'

watch(() => route.fullPath, closeMobileSidebar)

watch(mobileOpen, (open, _, onCleanup) => {
  if (!open || !import.meta.client) return
  const { overflow } = document.body.style
  document.body.style.overflow = 'hidden'
  onCleanup(() => { document.body.style.overflow = overflow })
})

let desktopQuery: MediaQueryList

function syncViewport() {
  isDesktop.value = desktopQuery.matches
  if (isDesktop.value) closeMobileSidebar()
}

function dismissDrawer() {
  if (!mobileOpen.value) return
  closeMobileSidebar()
  document.querySelector<HTMLButtonElement>('[aria-controls="app-sidebar"]')?.focus({ preventScroll: true })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented) dismissDrawer()
}

onMounted(() => {
  mounted.value = true
  desktopQuery = window.matchMedia('(min-width: 1024px)')
  syncViewport()
  desktopQuery.addEventListener('change', syncViewport)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  desktopQuery.removeEventListener('change', syncViewport)
  window.removeEventListener('keydown', onKeydown)
  closeMobileSidebar()
})
</script>

<template>
  <button
    type="button"
    class="absolute inset-0 z-40 bg-black/40 inert:invisible inert:opacity-0 motion-safe:transition-[opacity,visibility] motion-safe:duration-200 lg:hidden"
    :inert="!mobileOpen"
    aria-label="Close sidebar"
    @click="dismissDrawer"
  />
  <aside
    id="app-sidebar"
    class="border-catalog-sidebar-border bg-catalog-sidebar text-catalog-sidebar-foreground absolute inset-y-0 left-0 z-40 flex min-h-0 w-(--site-sidebar-width) shrink-0 flex-col border-r px-3 py-4 inert:invisible lg:static lg:z-auto"
    :class="{ 'max-lg:-translate-x-full': !mobileOpen, 'lg:-ml-(--site-sidebar-width)': !desktopOpen }"
    :inert="!sidebarOpen"
  >
    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <nav class="grow space-y-5" aria-label="Sidebar">
        <div v-for="section in sections" :key="section.label">
          <p class="text-catalog-muted-foreground mb-1.5 px-3 text-[11px] font-semibold tracking-[0.14em] uppercase">{{ section.label }}</p>
          <ul class="space-y-0.5">
            <li v-for="item in section.items" :key="item.label">
              <NuxtLink
                v-if="'to' in item"
                :to="item.to"
                :external="item.to === '/mcp'"
                :class="[itemClass, activePath === item.to ? activeClass : idleClass]"
                :aria-current="activePath === item.to ? 'page' : undefined"
                @click="closeMobileSidebar"
              >
                <UIcon :name="item.icon" class="size-4 shrink-0" aria-hidden="true" />
                {{ item.label }}
              </NuxtLink>
              <span v-else class="text-catalog-muted-foreground flex items-center gap-2 px-3 py-2 text-[13px] leading-4.5">
                <UIcon :name="item.icon" class="size-4.5 shrink-0" aria-hidden="true" />
                {{ item.label }}
              </span>
            </li>
          </ul>
        </div>
      </nav>
      <div class="border-catalog-sidebar-border bg-catalog-sidebar-accent/40 mt-4 shrink-0 rounded-lg border p-3.5">
        <p class="text-catalog-sidebar-foreground text-sm leading-snug font-semibold">Every builder deserves to be seen.</p>
        <p class="text-catalog-muted-foreground mt-2 text-xs leading-relaxed">Not just what you built. What you're building.</p>
        <NuxtLink
          to="/our-vision"
          class="text-catalog-primary mt-3 inline-flex items-center gap-1 text-sm font-medium"
          @click="closeMobileSidebar"
        >
          Why building.pub
          <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
        </NuxtLink>
      </div>
    </div>
  </aside>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  /* The desktop margin moves the content too. The mobile drawer slides over it. */
  #app-sidebar {
    transition: margin-left 220ms ease-out, translate 220ms ease-out, visibility 220ms;
  }
}
</style>
