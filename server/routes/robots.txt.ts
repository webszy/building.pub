import { renderRobotsTxt } from '../../shared/indexing'
import { siteBrand } from '../../shared/site'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return event.context.allowIndex ? renderRobotsTxt(siteBrand.canonicalOrigin) : 'User-agent: *\nDisallow: /\n'
})
