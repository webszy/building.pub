import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useHead, useRoute, useSeoMeta } from '#imports'
import { seo } from '~/config/seo'
import { isIndexablePath } from '~~/shared/indexing'

interface PageMetaOptions {
  title?: string
  description?: string
  path?: string
  ogTitle?: string
  ogDescription?: string
  image?: string
  robots?: MaybeRefOrGetter<string | undefined>
}

export function usePageMeta(options: MaybeRefOrGetter<PageMetaOptions> = {}) {
  const route = useRoute()
  const meta = computed(() => toValue(options))
  const title = computed(() => meta.value.title ?? seo.site.name)
  const description = computed(() => meta.value.description ?? seo.site.description)
  const canonical = computed(() => new URL(meta.value.path ?? route.path, seo.site.url).href)

  useSeoMeta({
    title: () => title.value,
    description: () => description.value,
    robots: () => {
      const explicit = toValue(meta.value.robots)
      if (typeof explicit === 'string') return explicit
      return isIndexablePath(route.path, Object.keys(route.query).length > 0) ? undefined : 'noindex'
    },
    ogTitle: () => meta.value.ogTitle ?? title.value,
    ogDescription: () => meta.value.ogDescription ?? description.value,
    ogSiteName: seo.site.name,
    ogType: 'website',
    ogUrl: () => canonical.value,
    ogImage: () => meta.value.image,
    twitterCard: () => meta.value.image ? 'summary_large_image' : 'summary',
    twitterTitle: () => meta.value.ogTitle ?? title.value,
    twitterDescription: () => meta.value.ogDescription ?? description.value,
    twitterImage: () => meta.value.image,
  })
  useHead(() => ({
    link: [{ key: 'canonical', rel: 'canonical', href: canonical.value }],
  }))
}
