import { eq, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { projects, builders, projectBuilders } from '../database/schema'
import { publishedProject, publicAttribution } from './projects'

export async function sitemapEntries(db: Database) {
  const [works, authors] = await db.batch([
    db.select({ slug: projects.slug, changed: projects.updatedAt }).from(projects).where(publishedProject).orderBy(projects.slug),
    db.select({ slug: builders.slug, changed: sql<number>`max(coalesce(${builders.updatedAt}, ${builders.publishedAt}), ${builders.publishedAt})` })
      .from(builders).innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
      .innerJoin(projects, eq(projects.id, projectBuilders.projectId)).where(publicAttribution)
      .groupBy(builders.id).orderBy(builders.slug),
  ])
  return [
    ...works.map(row => ({ path: '/product/' + row.slug, changed: row.changed })),
    ...authors.map(row => ({ path: '/builder/' + row.slug, changed: new Date(row.changed * 1000) })),
  ]
}
