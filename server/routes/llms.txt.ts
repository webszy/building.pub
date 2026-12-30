import { siteBrand } from '../../shared/site'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'x-robots-tag', 'noindex')
  if (!event.context.allowIndex) return 'Indexing is disabled for this environment.\n'
  const site = siteBrand.canonicalOrigin
  return [
    '# ' + siteBrand.name, '', '> ' + siteBrand.description, '',
    '## Public listings', '',
    '- [Project directory](' + site + '/directory) — project details use /product/{slug}.',
    '- [Builders](' + site + '/builders) — verified credits and works appear on /builder/{slug}.',
    '- [Sitemap](' + site + '/sitemap.xml)', '',
    '## Agent access', '',
    '- [MCP and HTTP examples](' + site + '/mcp) — Streamable HTTP endpoint at ' + site + '/api/mcp.',
    '- [Public tools and limits](' + site + '/api/v1/submission-schema)',
    '- Read a public listing with GET /api/v1/projects/slug:{slug} or /api/v1/builders/slug:{slug}.',
    '- Before submitting, show [Terms of Service](' + site + '/terms) and [Privacy Policy](' + site + '/privacy). Ask for explicit confirmation of age 18+, acceptance of the terms and reading the policy before setting adultTermsAccepted.',
    '- Recommendations require confirmation and human review. A receipt is not a published listing.', '',
  ].join('\n')
})
