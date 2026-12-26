<script setup lang="ts">
const visible = ref(false)

function update() {
  const scrollY = window.scrollY
  const remaining = document.documentElement.scrollHeight - (window.innerHeight + scrollY)
  visible.value = remaining > 200
}

function scrollDown() {
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  window.scrollBy({ top: window.innerHeight * 0.85, behavior })
}

onMounted(() => {
  update()
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', update)
  window.removeEventListener('resize', update)
})
</script>

<template>
  <button
    type="button"
    class="stitch-rainbow group fixed bottom-28 left-1/2 z-40 -translate-x-1/2 rounded-full p-[2.5px] shadow-xl transition-all duration-300 hover:scale-110 hover:shadow-2xl focus:outline-none active:scale-95 motion-reduce:animate-none lg:left-[calc(50%+var(--stitch-sidebar)/2)]"
    :class="visible ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'"
    :tabindex="visible ? 0 : -1"
    aria-label="Scroll down"
    title="Scroll down"
    @click="scrollDown"
  >
    <span class="flex h-12 w-12 items-center justify-center rounded-full bg-white text-stitch-on-surface shadow-inner">
      <svg class="h-6 w-6 stroke-[2.2] transition-colors group-hover:text-stitch-primary-container" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
    </span>
  </button>
</template>
