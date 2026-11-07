import { fileURLToPath } from 'node:url'
import { defineNuxtModule } from 'nuxt/kit'

/** Register the showcase only in nuxt dev; its source is outside app/pages and public/. */
export default defineNuxtModule({
  meta: { name: 'building-pub-design-system' },
  setup(_options, nuxt) {
    if (!nuxt.options.dev) return
    nuxt.hook('pages:extend', (pages) => {
      pages.push({
        name: 'design-system',
        path: '/__dev/design-system',
        file: fileURLToPath(new URL('../dev/design-system.vue', import.meta.url)),
      })
    })
  },
})
