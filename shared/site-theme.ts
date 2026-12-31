export const themeKey = 'site-theme'
export const siteThemes = ['bloom', 'breeze', 'dew', 'iris', 'classic', 'dark'] as const
export type SiteTheme = typeof siteThemes[number]
export const defaultTheme = siteThemes[0]

export function themeColor(id: SiteTheme) {
  return id === 'dark' ? '#101010' : id === 'classic' ? '#FAFAFA' : '#F5F7FA'
}

export function resolveTheme(value: string | null | undefined): SiteTheme {
  return siteThemes.find(id => id === value) ?? defaultTheme
}

// Render-blocking head script. Only build-time constants are interpolated.
// Leave Vue's SSR markup unchanged until hydration finishes.
export const themeBootstrap = `(() => {
  const themes = ${JSON.stringify(siteThemes)};
  let id = themes[0];
  try {
    const stored = localStorage.getItem('${themeKey}');
    if (themes.includes(stored)) id = stored;
    else if (stored !== null) localStorage.setItem('${themeKey}', id);
  } catch {}
  document.documentElement.dataset.theme = id;
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = ${JSON.stringify(siteThemes.map(themeColor))}[themes.indexOf(id)];
  document.head.append(meta);
})()`
