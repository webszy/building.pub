import { and, eq, sql } from 'drizzle-orm'
import { normalizeProjectUrl } from '../../../shared/projects'
import { identityLinks } from '../../../shared/builders'
import { tools, trustRule, type Fields, type Tool } from '../../../shared/agent-contract'
import type { Database } from '../../database/client'
import { projects, builders, submissions } from '../../database/schema'
import { getPublishedProjectBySlug, listPublishedProjects, publishedProject } from '../projects'
import { getPublishedBuilderBySlug, listPublishedBuilders } from '../builders'
import { DirectoryError } from '../../utils/directory-error'
import { IntakeError } from './access'

export async function catalog(db: Database, name: Tool, input: Fields, base: string) {
  const page = input.page ?? 1
  const pageSize = input.pageSize ?? 10
  const start = (page - 1) * pageSize
  const projectLink = (slug: string) => base + '/product/' + slug
  const builderLink = (slug: string) => base + '/builder/' + slug
  if (name === 'get_submission_schema') return {
    schemaVersion: '0.5.0', tools, trustRule, maxBodyBytes: 16384,
    rules: [
      'Anonymous recommendations require confirmation. Supply only public facts. For submit_project and submit_builder send idempotencyKey in the Idempotency-Key header over HTTP and reuse it on retry.',
      'Use a new random idempotencyKey per submission and one random batchId for each group of projects.',
      'A new project requires projectUrl, name, category and stage. Optionally use a public builderId or a new builder object with its own sourceUrl.',
      'Only for new projects, optionally include projectContactEmail with contactSourceUrl from an official public contact page, repository or store. If unavailable omit both. Never infer an address or copy account email.',
      'Check the result URL first. For a pending project, subscribe_submission_email accepts only an official candidate for administrator verification. Use the resultId from that URL. No idempotency key is needed. Existing contacts cannot be read or replaced.',
      'Use the result page form for a user who explicitly opts in. Both personal requests and reviewer-checked candidates require a separate recipient confirmation. Only one confirmed recipient can receive a publication notice. Never put email in public descriptions or evidence.',
      'A new builder may reference a public projectId. For credit only use submit_project with a public projectId and builderId without project fields.',
      'Include evidenceUrl and a short evidence note for every credit. Publication and attribution require human review. No ownership is granted.',
      'Share the returned url and optional builderUrl to check each result. An already_exists response links to existing public content.',
    ],
    examples: {
      builder: { name: 'Fixture', slug: 'fixture', type: 'Person', sourceUrl: 'https://author.example', confirmed: true, idempotencyKey: 'builder-example' },
      project: { projectUrl: 'https://app.example', sourceUrl: 'https://app.example', name: 'Fixture app', category: 'Design', stage: 'Building', batchId: 'demo', confirmed: true, idempotencyKey: 'project-example' },
    },
  }
  if (name === 'get_project' || name === 'get_builder') {
    const table = name === 'get_project' ? projects : builders
    const ref = input.idOrSlug!
    const slug = ref.startsWith('slug:') ? ref.slice(5)
      : (await db.select({ slug: table.slug }).from(table).where(eq(table.id, ref.slice(3))).get())?.slug
    if (!slug) throw new IntakeError(404, 'NOT_FOUND')
    if (name === 'get_project') {
      const project = await getPublishedProjectBySlug(db, slug)
      if (project) return { ...project, publicUrl: projectLink(slug) }
    } else {
      const builder = await getPublishedBuilderBySlug(db, slug)
      if (builder) return { ...builder, publicUrl: builderLink(slug), page, pageSize,
        projects: builder.projects.slice(start, start + pageSize).map(({ id, slug, name }) => ({ id, slug, name, publicUrl: projectLink(slug) })) }
    }
    throw new IntakeError(404, 'NOT_FOUND')
  }
  if (name === 'search_projects') {
    if (input.url) {
      const project = await exactProject(db, input.url)
      return { match: 'exact', items: project && page === 1 ? [{ ...project, publicUrl: projectLink(project.slug) }] : [] }
    }
    const result = await listPublishedProjects(db, { page, pageSize, q: input.q!, sort: 'published' })
    return { match: 'candidate', page, total: result.total, items: result.projects.map(p => ({ ...p, publicUrl: projectLink(p.slug) })) }
  }
  const link = identityLinks({ websiteUrl: input.url })[0]
  const rows = (await listPublishedBuilders(db)).builders.filter(b => input.slug ? b.slug === input.slug
    : input.url ? !!link && identityLinks(b).includes(link) : b.name.toLowerCase().includes(input.q!.toLowerCase()))
  return { match: input.q ? 'candidate' : 'exact', page, total: rows.length,
    items: rows.slice(start, start + pageSize).map(b => ({ ...b, publicUrl: builderLink(b.slug) })) }
}

export async function exactProject(db: Database, raw: string) {
  const url = normalizeProjectUrl(raw)
  const [row, conflict] = await db.select({ slug: projects.slug }).from(projects).where(and(publishedProject,
    sql`(${projects.normalizedUrl} = ${url} or ${projects.id} in (select project_id from ${submissions} where status='approved' and normalized_url=${url}))`)).limit(2)
  if (conflict) throw new DirectoryError('URL_TAKEN')
  return row && await getPublishedProjectBySlug(db, row.slug)
}
