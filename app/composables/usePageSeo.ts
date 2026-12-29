import { usePageMeta } from './usePageMeta'

export function usePageSeo(options: {
  title: string
  description: string
  path: string
  robots?: string
}) {
  usePageMeta({ ...options, unavailable: !!options.robots })
}
