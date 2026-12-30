import { and, asc, count, countDistinct, desc, eq, exists, gte, inArray, lte, sql, type SQL, type SQLWrapper } from 'drizzle-orm'
import type { Database } from '../database/client'
import { enabledUser } from './account-lifecycle'
import { builders, claimRequests, projectBuilders, projects, users } from '../database/schema'
import {
  normalizeProjectUrl,
  projectCategories,
  projectKinds,
  projectSearchPattern,
  type ClaimStatus,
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

// NULL (draft/withdrawn) and future timestamps both fail these comparisons.
export const publishedProject = lte(projects.publishedAt, sql`unixepoch()`)
export const verifiedAttribution = lte(projectBuilders.verifiedAt, sql`unixepoch()`)
export const personalProfile = sql`(${builders.type} is null or ${builders.type}='Person')`
export const authorizedProfile = sql`(not ${personalProfile} or exists (
  select 1 from claim_requests c join users u on u.id=c.user_id
  where c.builder_id=${builders.id} and c.identity_verified_by is not null and c.profile_consented_at is not null
    and not exists (select 1 from account_cleanup ac where ac.subject=u.clerk_user_id and ac.deleted=1)
))`
export const publicAttribution = and(publishedProject, verifiedAttribution, authorizedProfile, lte(builders.publishedAt, sql`unixepoch()`))
export const publicCredit = and(publishedProject, verifiedAttribution, sql`${projectBuilders.creditId} is not null`,
  sql`((${projectBuilders.publicSource} is not null and ${projectBuilders.publicName} is not null) or (${publicAttribution}))`)

export function activeClaim(db: Database, kind: 'project' | 'builder', target: string | SQLWrapper, actor?: string, claimId?: string) {
  const resource = kind === 'project' ? claimRequests.projectId : claimRequests.builderId
  return db.select({ id: claimRequests.id }).from(claimRequests)
    .innerJoin(users, eq(users.id, claimRequests.userId))
    .where(and(eq(resource, target), eq(claimRequests.status, 'approved'), enabledUser,
      actor === undefined ? undefined : eq(claimRequests.userId, actor),
      claimId === undefined ? undefined : eq(claimRequests.id, claimId)))
}

// Project only a public status, without joining applicant identities into directory rows.
export function publicClaimStatus(db: Database, kind: 'project' | 'builder') {
  const current = activeClaim(db, kind, kind === 'project' ? projects.id : builders.id)
  return sql<ClaimStatus>`case when ${exists(current)} then 'claimed' else 'unclaimed' end`
}

// Internal lookups include drafts so duplicate checks cannot miss reserved URLs.
export async function getProjectById(database: Database, id: string) {
  return await database.select().from(projects).where(eq(projects.id, id)).get() ?? null
}

export async function findProjectByUrl(database: Database, url: string) {
  return await database.select().from(projects).where(eq(projects.normalizedUrl, normalizeProjectUrl(url))).get() ?? null
}

async function publishedCatalog(database: Database): Promise<PublishedCatalogStats> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const [projectRows, openSourceRows, launchRows, builderRows] = await Promise.all([
    database.select({ total: count() }).from(projects).where(publishedProject),
    database.select({ total: count() }).from(projects).where(and(publishedProject, eq(projects.isOpenSource, true))),
    database.select({ total: count() }).from(projects).where(and(publishedProject, gte(projects.firstPublishedAt, weekAgo))),
    database.select({ total: countDistinct(builders.id) }).from(builders)
      .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
      .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
      .where(publicAttribution),
  ])
  return {
    projects: Number(projectRows[0]?.total ?? 0),
    openSource: Number(openSourceRows[0]?.total ?? 0),
    launchesThisWeek: Number(launchRows[0]?.total ?? 0),
    builders: Number(builderRows[0]?.total ?? 0),
  }
}

// One verified pair per project. An independently sourced credit never
// inherits a private slug, avatar, biography, or free-form reviewer evidence.
async function loadProjectBuilders(database: Database, projectIds: string[]) {
  const byProject = new Map<string, Pick<ProjectPublic, 'builders' | 'credit'>>()
  if (!projectIds.length) return byProject
  const links = await database.select({
    projectId: projectBuilders.projectId,
    creditId: projectBuilders.creditId, publicName: projectBuilders.publicName, publicSource: projectBuilders.publicSource,
    visible: sql<number>`case when ${publicAttribution} then 1 else 0 end`,
    id: builders.id, name: builders.name, slug: builders.slug, avatarUrl: builders.avatarUrl,
  }).from(projectBuilders)
    .innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(publishedProject, verifiedAttribution, inArray(projectBuilders.projectId, projectIds)))
  for (const link of links) {
    const { id, name, slug, avatarUrl, creditId, publicName, publicSource } = link
    const result: Pick<ProjectPublic, 'builders' | 'credit'> = {
      builders: link.visible ? [{ id, name, slug, avatarUrl }] : [],
    }
    if (creditId && (link.visible || (publicName && publicSource))) {
      result.credit = { id: creditId, name: publicName ?? name, sourceUrl: publicSource }
    }
    byProject.set(link.projectId, result)
  }
  return byProject
}

export function publicProject(row: typeof projects.$inferSelect, projectBuilders: ProjectBuilderPublic[], claimStatus: ClaimStatus): ProjectPublic {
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
    publishedAt: row.firstPublishedAt?.toISOString() ?? null,
    updatedAt: (row.updatedAt ?? row.publishedAt).toISOString(),
    claimStatus,
    builders: projectBuilders,
  }
}

export async function getPublishedProjectBySlug(database: Database, slug: string): Promise<ProjectPublic | null> {
  const [row] = await database
    .select({ project: projects, claimStatus: publicClaimStatus(database, 'project') })
    .from(projects)
    .where(and(eq(projects.slug, slug), publishedProject))
    .limit(1)
  if (!row) return null

  const buildersByProject = await loadProjectBuilders(database, [row.project.id])
  return { ...publicProject(row.project, [], row.claimStatus), ...buildersByProject.get(row.project.id) }
}

export async function listPublishedProjects(database: Database, query: ProjectListQuery): Promise<ProjectListData> {
  const conditions: SQL[] = [publishedProject]
  if (query.category) conditions.push(eq(projects.category, query.category))
  if (query.stage) conditions.push(eq(projects.stage, query.stage))
  if (query.q) conditions.push(searchCondition(query.q))
  const where = and(...conditions)
  const order = query.sort === 'name'
    ? [asc(projects.name), asc(projects.id)]
    : query.sort === 'name_desc'
      ? [desc(projects.name), asc(projects.id)]
      : [desc(projects.firstPublishedAt), asc(projects.id)]

  const [rows, totalRows, catalog] = await Promise.all([
    database
      .select({ project: projects, claimStatus: publicClaimStatus(database, 'project') })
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

  const buildersByProject = await loadProjectBuilders(database, rows.map(row => row.project.id))

  return {
    projects: rows.map(({ project, claimStatus }) => ({ ...publicProject(project, [], claimStatus), ...buildersByProject.get(project.id) })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / query.pageSize),
    catalog,
  }
}
