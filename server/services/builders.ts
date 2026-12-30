import { and, asc, count, desc, eq } from 'drizzle-orm'
import type { BuilderDetail, BuilderPublic } from '../../shared/builders'
import type { Database } from '../database/client'
import { builders, projectBuilders, projects } from '../database/schema'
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

export async function listPublishedBuilders(database: Database) {
  const rows = await database.select({ builder: builders, projectCount: count(), claimStatus: publicClaimStatus(database, 'builder') }).from(builders)
    .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(publicAttribution)
    .groupBy(builders.id)
    .orderBy(desc(builders.firstPublishedAt), asc(builders.id))

  return {
    builders: rows.map(row => publicBuilder(row.builder, row.projectCount, row.claimStatus)),
    total: rows.length,
    projectCount: rows.reduce((sum, row) => sum + row.projectCount, 0),
  }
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
