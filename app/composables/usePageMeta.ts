import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useHead, useRoute, useSeoMeta, useState } from '#imports'
import { seo } from '~/config/seo'
import { isIndexablePath } from '~~/shared/indexing'
import { defaultImage } from '~~/shared/page-content'

interface PageMetaOptions {
  unavailable?: boolean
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
  const allowed = useState<boolean>('allow-index')
  const preview = useState<string | null>('preview-origin').value
  const origin = typeof preview === 'string' ? preview : seo.site.url
  const canonical = computed(() => meta.value.unavailable || !meta.value.path ? undefined : origin + meta.value.path)
  const image = computed(() => {
    const src = meta.value.image || defaultImage
    return src === defaultImage ? origin + new URL(defaultImage).pathname : src
  })

  useSeoMeta({
    title: () => title.value,
    description: () => description.value,
    robots: () => {
      const explicit = toValue(meta.value.robots)
      if (typeof explicit === 'string') return explicit
      const filtered = Object.keys(route.query).some(key => !/^utm_[a-z0-9_]+$/i.test(key))
      return allowed.value && isIndexablePath(route.path, filtered) ? 'index, follow' : 'noindex'
    },
    ogTitle: () => meta.value.ogTitle ?? title.value,
    ogDescription: () => meta.value.ogDescription ?? description.value,
    ogSiteName: seo.site.name,
    ogType: 'website',
    ogUrl: () => canonical.value,
    ogImage: () => image.value,
    twitterCard: 'summary_large_image',
    twitterTitle: () => meta.value.ogTitle ?? title.value,
    twitterDescription: () => meta.value.ogDescription ?? description.value,
    twitterImage: () => image.value,
  })
  useHead(() => ({
    link: canonical.value ? [{ key: 'canonical', rel: 'canonical', href: canonical.value }] : [],
  }))
  return origin
}
