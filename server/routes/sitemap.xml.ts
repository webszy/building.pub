import { renderSitemapXml } from '../../shared/indexing'
import { siteBrand } from '../../shared/site'
import { runDatabaseOperation } from '../database/client'
import { sitemapEntries } from '../services/sitemap'

export default defineEventHandler(async (event) => {
  const preview = getQuery(event).preview === '1' && event.context.previewOrigin
  const allowed = event.context.allowIndex === true || !!preview
  const entries = allowed ? await runDatabaseOperation(event, sitemapEntries) : []
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return renderSitemapXml(preview || siteBrand.canonicalOrigin, entries, allowed)
})
