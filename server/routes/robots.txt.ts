import { renderRobotsTxt } from '../../shared/indexing'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return renderRobotsTxt(useRuntimeConfig(event).public.siteUrl)
})
