import { defaultTheme, resolveTheme, themeColor, themeKey, type SiteTheme } from '~~/shared/site-theme'

export function useSiteChrome() {
  const desktopOpen = useState('site-sidebar-desktop', () => true)
  const mobileOpen = useState('site-sidebar-mobile', () => false)
  const isDesktop = useState('site-sidebar-wide', () => true)
  const sidebarOpen = computed(() => isDesktop.value ? desktopOpen.value : mobileOpen.value)
  const searchOpen = useState('site-search-open', () => false)
  const searchQuery = useState('site-search-query', () => '')
  const theme = useState<SiteTheme>(themeKey, () => defaultTheme)

  function toggleSidebar() {
    if (isDesktop.value) desktopOpen.value = !desktopOpen.value
    else mobileOpen.value = !mobileOpen.value
  }

  function closeMobileSidebar() {
    mobileOpen.value = false
  }

  function openSearch() {
    searchOpen.value = true
  }

  function closeSearch() {
    searchOpen.value = false
  }

  function setTheme(value: SiteTheme) {
    theme.value = value
    try {
      localStorage.setItem(themeKey, value)
    } catch { /* The in-memory preference still works for this visit. */ }
  }

  // Called once by the shared layout, including the Nuxt error page.
  function bindTheme() {
    let timer: ReturnType<typeof setTimeout>
    function sync(event: StorageEvent) {
      if (event.key !== themeKey && event.key !== null) return
      try {
        if (event.storageArea === localStorage) theme.value = resolveTheme(event.newValue)
      } catch { /* Storage access may have been revoked. */ }
    }

    onMounted(() => {
      const root = document.documentElement
      theme.value = resolveTheme(root.dataset.theme)
      window.addEventListener('storage', sync)
      watch(theme, (value) => {
        root.dataset.themeChanging = ''
        root.dataset.theme = value
        const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
        if (meta) meta.content = themeColor(value)
        clearTimeout(timer)
        timer = setTimeout(() => { delete root.dataset.themeChanging }, 250)
      }, { flush: 'sync' })
    })
    onBeforeUnmount(() => {
      window.removeEventListener('storage', sync)
      clearTimeout(timer)
      delete document.documentElement.dataset.themeChanging
    })
  }

  return {
    desktopOpen,
    mobileOpen,
    isDesktop,
    sidebarOpen,
    searchOpen,
    searchQuery,
    theme,
    toggleSidebar,
    closeMobileSidebar,
    openSearch,
    closeSearch,
    setTheme,
    bindTheme,
  }
}
