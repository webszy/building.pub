import { renderSitemapXml } from '../../shared/indexing'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return renderSitemapXml(useRuntimeConfig(event).public.siteUrl)
})
