import { serializeGraph } from '~~/shared/geo'
import { isIndexablePath } from '~~/shared/indexing'
import { absoluteSiteUrl } from '~~/shared/site'

export function usePublicGraph(source: () => Parameters<typeof serializeGraph>[0] | null) {
  const route = useRoute()
  const allowed = useState<boolean>('allow-index')
  useHead(() => {
    const filtered = Object.keys(route.query).some(key => !/^utm_[a-z0-9_]+$/i.test(key))
    const data = allowed.value && isIndexablePath(route.path, filtered) ? source() : null
    if (!data) return { script: [], link: [] }
    const match = /^\/(product|builder)\/([a-z0-9-]+)$/.exec(route.path)
    const endpoint = match && '/api/' + (match[1] === 'product' ? 'projects' : 'builders') + '/' + match[2]
    return {
      script: [{ key: 'public-graph', type: 'application/ld+json', innerHTML: serializeGraph(data) }],
      link: endpoint ? [{ key: 'public-json', rel: 'alternate', type: 'application/json', href: absoluteSiteUrl(endpoint) }] : [],
    }
  })
}
