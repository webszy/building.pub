<script setup lang="ts">
const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const route = useRoute()
const isDesktop = ref(true)
let desktopQuery: MediaQueryList | undefined

const explore = [
  { label: 'Discover', to: '/', icon: 'explore' },
  { label: 'Directory', to: '/directory', icon: 'grid_view' },
  { label: 'Builders', to: '/builders', icon: 'group' },
]

const topics = [
  { label: 'AI & Agents', icon: 'smart_toy' },
  { label: 'Developer Tools', icon: 'terminal' },
  { label: 'Web Apps', icon: 'web' },
  { label: 'Mobile Apps', icon: 'smartphone' },
  { label: 'Design', icon: 'draw' },
  { label: 'Open Source', icon: 'code_blocks' },
]

function isActive(to: string) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}

function syncDesktop() {
  isDesktop.value = desktopQuery?.matches ?? true
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open) emit('close')
}

onMounted(() => {
  desktopQuery = window.matchMedia('(min-width: 1024px)')
  syncDesktop()
  desktopQuery.addEventListener('change', syncDesktop)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  desktopQuery?.removeEventListener('change', syncDesktop)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <button
    v-show="open"
    type="button"
    class="fixed inset-0 top-16 z-20 bg-black/30 lg:hidden"
    aria-label="Close menu"
    @click="emit('close')"
  />
  <aside
    id="app-sidebar"
    class="fixed top-16 bottom-0 left-0 z-30 flex w-[var(--stitch-sidebar)] flex-col justify-between overflow-y-auto border-r border-stitch-border-subtle bg-stitch-surface-card transition-transform duration-200 lg:translate-x-0"
    :class="open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'"
    :inert="!isDesktop && !open"
  >
    <div class="flex flex-col gap-6 p-4">
      <div class="flex flex-col gap-1 border-b border-stitch-border-subtle pb-4 md:hidden">
        <NuxtLink
          class="rounded-lg px-2 py-2 text-stitch-body-sm font-medium text-stitch-text-muted transition-colors hover:bg-stitch-surface-container-low hover:text-stitch-on-surface"
          to="/our-vision"
          @click="emit('close')"
        >
          Our Vision
        </NuxtLink>
        <NuxtLink
          class="rounded-lg px-2 py-2 text-stitch-body-sm font-medium text-stitch-text-muted transition-colors hover:bg-stitch-surface-container-low hover:text-stitch-on-surface"
          to="/pricing"
          @click="emit('close')"
        >
          Pricing
        </NuxtLink>
      </div>
      <div class="flex flex-col gap-1">
        <span class="px-2 pb-1 text-stitch-label-sm font-semibold tracking-wider text-stitch-text-muted uppercase">Explore</span>
        <nav class="flex flex-col gap-1" aria-label="Explore">
          <NuxtLink
            v-for="item in explore"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-3 rounded-lg px-2 py-2 text-stitch-body-sm transition-colors"
            :class="isActive(item.to) ? 'bg-stitch-surface-container-low font-semibold text-stitch-on-surface' : 'text-stitch-text-muted hover:bg-stitch-surface-container-low hover:text-stitch-on-surface'"
            :aria-current="isActive(item.to) ? 'page' : undefined"
            @click="emit('close')"
          >
            <span
              class="material-symbols-outlined text-xl"
              :class="isActive(item.to) ? 'text-stitch-primary-container' : undefined"
              aria-hidden="true"
            >{{ item.icon }}</span>
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>
      </div>
      <div class="flex flex-col gap-1">
        <span class="px-2 pb-1 text-stitch-label-sm font-semibold tracking-wider text-stitch-text-muted uppercase">Topics & Stacks</span>
        <div class="flex flex-col gap-1">
          <div
            v-for="topic in topics"
            :key="topic.label"
            class="flex items-center gap-3 rounded-lg px-2 py-1.5 text-stitch-body-sm text-stitch-text-muted"
          >
            <span class="material-symbols-outlined text-lg" aria-hidden="true">{{ topic.icon }}</span>
            <span>{{ topic.label }}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="mt-4 w-full bg-stitch-surface-bright px-2 py-2">
      <p class="text-center text-stitch-label-sm leading-relaxed whitespace-nowrap text-[#59443b] italic">“Every builder deserves to be seen.”</p>
    </div>
  </aside>
</template>
