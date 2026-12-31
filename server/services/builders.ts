import { and, asc, count, countDistinct, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import {
  BUILDER_PAGE_SIZE, BUILDER_SEARCH_MAX, builderSorts, builderTypes,
  type BuilderDetail, type BuilderDirectoryEntry, type BuilderPublic,
} from '../../shared/builders'
import type { Database } from '../database/client'
import { builders, projectBuilders, projects } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { publicAttribution, publicClaimStatus, publicProject } from './projects'

// Private lookups also see unpublished records. Exact slug is the identity key.
export async function getBuilderById(database: Database, id: string) {
  return await database.select().from(builders).where(eq(builders.id, id)).get() ?? null
}

export async function findBuilderBySlug(database: Database, slug: string) {
  return await database.select().from(builders).where(eq(builders.slug, slug)).get() ?? null
}

function publicBuilder(row: typeof builders.$inferSelect, projectCount: number, claimStatus: BuilderPublic['claimStatus']): BuilderPublic {
  if (!row.publishedAt || !projectCount) throw new Error('UNPUBLISHED_BUILDER_IN_PUBLIC_RESPONSE')
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    avatarUrl: row.avatarUrl,
    type: row.type,
    headline: row.headline,
    bio: row.bio,
    websiteUrl: row.websiteUrl,
    githubUrl: row.githubUrl,
    xUrl: row.xUrl,
    linkedinUrl: row.linkedinUrl,
    publishedAt: row.firstPublishedAt?.toISOString() ?? null,
    updatedAt: (row.updatedAt && row.updatedAt > row.publishedAt ? row.updatedAt : row.publishedAt).toISOString(),
    claimStatus,
    projectCount,
  }
}

function publishedBuildersQuery(database: Database, filters?: SQL) {
  return database.select({ builder: builders, projectCount: count(), claimStatus: publicClaimStatus(database, 'builder') }).from(builders)
    .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(publicAttribution, filters))
    .groupBy(builders.id)
}

export async function listPublishedBuilders(database: Database) {
  const rows = await publishedBuildersQuery(database)
    .orderBy(desc(builders.firstPublishedAt), asc(builders.id))

  return {
    builders: rows.map(row => publicBuilder(row.builder, row.projectCount, row.claimStatus)),
    total: rows.length,
    projectCount: rows.reduce((sum, row) => sum + row.projectCount, 0),
  }
}

const directoryQuery = z.object({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int()).default(1),
  sort: z.enum(builderSorts).default('recent'),
  type: z.enum(['all', ...builderTypes]).default('all'),
  q: z.string().trim().max(BUILDER_SEARCH_MAX).default(''),
})

export async function listBuilderDirectory(database: Database, input: unknown) {
  const parsed = directoryQuery.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_QUERY')
  const { sort, type, q } = parsed.data
  const filters = and(
    type === 'all' ? undefined : eq(builders.type, type),
    q ? or(...[builders.name, builders.slug, builders.type, builders.headline].map(field =>
      sql`instr(lower(${field}), lower(${q})) > 0`,
    )) : undefined,
  )
  const [totals] = await database.select({ total: countDistinct(builders.id), projectCount: count() }).from(builders)
    .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(publicAttribution, filters))
  if (!totals?.total) return { builders: [], total: 0, projectCount: 0, page: 1 }

  const page = Math.min(parsed.data.page, Math.ceil(totals.total / BUILDER_PAGE_SIZE))
  const byName = sql`${builders.name} collate nocase`
  const primary = {
    recent: [], projects: [desc(count())], 'name-asc': [asc(byName)], 'name-desc': [desc(byName)],
  }[sort]
  const rows = await publishedBuildersQuery(database, filters)
    .orderBy(...primary, desc(builders.firstPublishedAt), asc(builders.id))
    .limit(BUILDER_PAGE_SIZE)
    .offset((page - 1) * BUILDER_PAGE_SIZE)

  // A verified project has a single builder. Recheck visibility when loading
  // the page's summaries so withdrawn work never survives as a stale credit.
  const summaries = await database.select({
    builderId: projectBuilders.builderId, id: projects.id, slug: projects.slug, name: projects.name, logoUrl: projects.logoUrl,
  }).from(projectBuilders)
    .innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(publicAttribution, inArray(projectBuilders.builderId, rows.map(row => row.builder.id))))
    .orderBy(desc(projects.firstPublishedAt), asc(projects.id))
  const portfolios = new Map<string, BuilderDirectoryEntry['projects']>()
  for (const { builderId, ...project } of summaries) {
    const items = portfolios.get(builderId) ?? []
    items.push(project)
    portfolios.set(builderId, items)
  }
  const entries = rows.flatMap<BuilderDirectoryEntry>(({ builder, claimStatus }) => {
    const portfolio = portfolios.get(builder.id)
    return portfolio ? [{ ...publicBuilder(builder, portfolio.length, claimStatus), projects: portfolio }] : []
  })
  return { ...totals, page, builders: entries }
}

export async function getPublishedBuilderBySlug(database: Database, slug: string): Promise<BuilderDetail | null> {
  const rows = await database.select({
    builder: builders, project: projects,
    builderClaim: publicClaimStatus(database, 'builder'), projectClaim: publicClaimStatus(database, 'project'),
  }).from(builders)
    .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(eq(builders.slug, slug), publicAttribution))
    .orderBy(desc(projects.firstPublishedAt), asc(projects.id))
  if (!rows[0]) return null
  const { id, name, avatarUrl } = rows[0].builder
  return {
    ...publicBuilder(rows[0].builder, rows.length, rows[0].builderClaim),
    projects: rows.map(row => publicProject(row.project, [{ id, name, slug, avatarUrl }], row.projectClaim)),
  }
}
