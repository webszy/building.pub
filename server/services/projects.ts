import { and, asc, count, desc, eq, gte, inArray, isNotNull, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../database/client'
import { builders, projectBuilders, projects } from '../database/schema'
import {
  projectCategories,
  projectKinds,
  projectSearchPattern,
  projectStages,
  type ProjectBuilderPublic,
  type ProjectCategory,
  type ProjectKind,
  type ProjectListData,
  type ProjectListQuery,
  type ProjectPublic,
  type ProjectStage,
  type PublishedCatalogStats,
} from '../../shared/projects'

function listed<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

function asCategory(value: string): ProjectCategory {
  if (!listed(projectCategories, value)) throw new Error('INVALID_PROJECT_CATEGORY')
  return value
}

function asStage(value: string): ProjectStage {
  if (!listed(projectStages, value)) throw new Error('INVALID_PROJECT_STAGE')
  return value
}

function asKind(value: string | null): ProjectKind | null {
  if (value === null) return null
  if (!listed(projectKinds, value)) throw new Error('INVALID_PROJECT_KIND')
  return value
}

function searchCondition(q: string): SQL {
  const pattern = projectSearchPattern(q)
  return sql`(
    lower(${projects.name}) like ${pattern} escape '\\'
    or lower(coalesce(${projects.tagline}, '')) like ${pattern} escape '\\'
    or lower(coalesce(${projects.description}, '')) like ${pattern} escape '\\'
  )`
}

async function publishedCatalog(database: Database): Promise<PublishedCatalogStats> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const [projectRows, openSourceRows, launchRows, builderRows] = await Promise.all([
    database.select({ total: count() }).from(projects).where(isNotNull(projects.publishedAt)),
    database.select({ total: count() }).from(projects).where(and(isNotNull(projects.publishedAt), eq(projects.isOpenSource, true))),
    database.select({ total: count() }).from(projects).where(and(isNotNull(projects.publishedAt), gte(projects.publishedAt, weekAgo))),
    database.select({ total: count() }).from(builders),
  ])
  return {
    projects: Number(projectRows[0]?.total ?? 0),
    openSource: Number(openSourceRows[0]?.total ?? 0),
    launchesThisWeek: Number(launchRows[0]?.total ?? 0),
    builders: Number(builderRows[0]?.total ?? 0),
  }
}

async function loadProjectBuilders(database: Database, projectIds: string[]) {
  const buildersByProject = new Map<string, ProjectBuilderPublic[]>()
  if (projectIds.length === 0) return buildersByProject

  const links = await database
    .select({
      projectId: projectBuilders.projectId,
      id: builders.id,
      slug: builders.slug,
      name: builders.name,
      avatarUrl: builders.avatarUrl,
    })
    .from(projectBuilders)
    .innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .where(inArray(projectBuilders.projectId, projectIds))
    .orderBy(asc(builders.name), asc(builders.id))
  for (const link of links) {
    const list = buildersByProject.get(link.projectId) ?? []
    list.push({
      id: link.id,
      slug: link.slug,
      name: link.name,
      avatarUrl: link.avatarUrl,
    })
    buildersByProject.set(link.projectId, list)
  }
  return buildersByProject
}

function publicProject(row: typeof projects.$inferSelect, projectBuilders: ProjectBuilderPublic[]): ProjectPublic {
  if (!row.publishedAt) throw new Error('UNPUBLISHED_PROJECT_IN_PUBLIC_RESPONSE')
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    websiteUrl: row.websiteUrl,
    tagline: row.tagline,
    description: row.description,
    logoUrl: row.logoUrl,
    previewImageUrl: row.previewImageUrl,
    category: asCategory(row.category),
    kind: asKind(row.kind),
    stage: asStage(row.stage),
    isOpenSource: row.isOpenSource,
    publishedAt: row.publishedAt.toISOString(),
    // There is no persisted ownership verification yet. Associations and
    // approval only establish directory data, never a verified claim.
    claimStatus: 'unclaimed',
    builders: projectBuilders,
  }
}

export async function getPublishedProjectBySlug(database: Database, slug: string): Promise<ProjectPublic | null> {
  const [row] = await database
    .select()
    .from(projects)
    .where(and(eq(projects.slug, slug), isNotNull(projects.publishedAt)))
    .limit(1)
  if (!row) return null

  const buildersByProject = await loadProjectBuilders(database, [row.id])
  return publicProject(row, buildersByProject.get(row.id) ?? [])
}

export async function listPublishedProjects(database: Database, query: ProjectListQuery): Promise<ProjectListData> {
  const conditions: SQL[] = [isNotNull(projects.publishedAt)]
  if (query.category) conditions.push(eq(projects.category, query.category))
  if (query.stage) conditions.push(eq(projects.stage, query.stage))
  if (query.q) conditions.push(searchCondition(query.q))
  const where = and(...conditions)
  const order = query.sort === 'name'
    ? [asc(projects.name), asc(projects.id)]
    : query.sort === 'name_desc'
      ? [desc(projects.name), asc(projects.id)]
      : [desc(projects.publishedAt), asc(projects.id)]

  const [rows, totalRows, catalog] = await Promise.all([
    database
      .select()
      .from(projects)
      .where(where)
      .orderBy(...order)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    database
      .select({ total: count() })
      .from(projects)
      .where(where),
    publishedCatalog(database),
  ])
  const total = Number(totalRows[0]?.total ?? 0)

  const buildersByProject = await loadProjectBuilders(database, rows.map(row => row.id))

  return {
    projects: rows.map(row => publicProject(row, buildersByProject.get(row.id) ?? [])),
    page: query.page,
    pageSize: query.pageSize,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / query.pageSize),
    catalog,
  }
}
