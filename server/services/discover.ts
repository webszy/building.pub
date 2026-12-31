import { and, count, eq, inArray, lte, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  batchSize, discoverCategories, discoverTabs, maxExclusions, projectIdPattern, type DiscoverProject,
} from '../../shared/discover'
import { projectStages } from '../../shared/projects'
import type { Database } from '../database/client'
import { builders, discoveryEvents, discoverImpressions as impressions, projectBuilders as links, projects } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { rankDiscover, selectHomeBuilders } from './discover-ranking'
import { publicAttribution, publicClaimStatus, publishedProject, verifiedAttribution } from './projects'
import { consumeIpWindow } from './submissions'

const day = 86400
const rankingWindow = 7 * day
const retention = 30 * day
const projectId = z.string().regex(projectIdPattern)
const querySchema = z.strictObject({
  seed: z.string().regex(/^[\w-]{1,64}$/),
  tab: z.enum(discoverTabs.map(tab => tab.value)).default('for-you'),
  category: z.enum(discoverCategories).optional(),
  stage: z.enum(projectStages).optional(),
  size: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.number().max(batchSize)).default(batchSize),
  exclude: z.string().max(8192).transform(value => value.split(',')).pipe(z.array(projectId).max(maxExclusions)).default([]),
  home: z.literal('1').optional(),
})
const reportSchema = z.strictObject({
  session: z.uuidv4(),
  ids: z.array(projectId).min(1).max(batchSize),
  analytics: z.literal(true),
})

async function recentCounts(db: Database) {
  try {
    // Purge on active reads too, even when all current visitors have opted out.
    const expired = lte(impressions.seenAt, sql`unixepoch() - ${retention}`)
    const expiredActions = lte(discoveryEvents.occurred, sql`unixepoch() - ${retention}`)
    if (await db.select({ at: discoveryEvents.occurred }).from(discoveryEvents).where(expiredActions).get()) {
      await db.delete(discoveryEvents).where(expiredActions)
    }
    const oldest = await db.select({ at: impressions.seenAt }).from(impressions).where(expired).limit(1)
    if (oldest.length) await db.delete(impressions).where(expired)
    const rows = await db.select({ id: impressions.projectId, total: count() }).from(impressions)
      .where(sql`${impressions.seenAt} between unixepoch() - ${rankingWindow} and unixepoch()`)
      .groupBy(impressions.projectId)
    return new Map(rows.map(row => [row.id, row.total]))
  } catch {
    console.warn('[discover] Recent impression counts unavailable')
    return new Map<string, number>()
  }
}

export async function discover(db: Database, input: unknown) {
  const parsed = querySchema.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_QUERY')
  const { category, stage, tab, size, seed, exclude, home } = parsed.data
  const excluded = new Set(exclude)
  const filters = and(
    category === 'Open Source' ? eq(projects.isOpenSource, true) : category && eq(projects.category, category),
    stage && eq(projects.stage, stage))
  // Home filters apply to New Projects, never to the daily selection or portfolio counts.
  const eligible = home ? publishedProject : and(publishedProject, filters)
  const matches = home && filters ? sql<number>`${filters}` : sql<number>`1`
  // Only one verified credit per project. Both joins must be optional for unsigned projects.
  const candidates = await db.select({
    id: projects.id, published: projects.firstPublishedAt, builderId: builders.id, matches,
    hasCover: home ? sql<number>`${projects.previewImageUrl} is not null` : sql<number>`0`,
  })
    .from(projects)
    .leftJoin(links, and(eq(links.projectId, projects.id), verifiedAttribution))
    .leftJoin(builders, and(eq(builders.id, links.builderId), publicAttribution))
    .where(eligible)
  const totals = await recentCounts(db)
  const projectCounts = new Map<string, number>()
  if (home) {
    for (const { builderId } of candidates) {
      if (builderId) projectCounts.set(builderId, (projectCounts.get(builderId) ?? 0) + 1)
    }
  }
  const visible = candidates.filter(row => !excluded.has(row.id))
    .map(row => ({ ...row, published: row.published?.getTime() ?? Number.NEGATIVE_INFINITY, impressions: totals.get(row.id) ?? 0 }))
  const pool = visible.filter(row => row.matches && (tab !== 'trending' || totals.has(row.id)))
  const picks = rankDiscover(pool, seed, size, 2, tab)
  const highlights = home ? visible.sort((a, b) => b.published - a.published || a.id.localeCompare(b.id)) : []
  const authors = home ? selectHomeBuilders(highlights, Math.floor(Date.now() / (day * 1000))) : []
  const recent = highlights.filter(row => Number.isFinite(row.published)).slice(0, 4)
  // At most 18 grid cards + 6 × 3 portfolio works + 4 recent, in one bounded D1 read.
  const ids = [...new Set([...picks.map(p => p.id), ...authors.flatMap(author => author.projectIds), ...recent.map(p => p.id)])]
  const rows = ids.length ? await db.select({
    id: projects.id, name: projects.name, slug: projects.slug, tagline: projects.tagline, category: projects.category,
    stage: projects.stage, logoUrl: projects.logoUrl, coverUrl: projects.previewImageUrl, matches,
    claimStatus: publicClaimStatus(db, 'project'),
    builder: {
      id: builders.id, slug: builders.slug, name: builders.name, avatarUrl: builders.avatarUrl,
      headline: builders.headline, bio: builders.bio, website: builders.websiteUrl, github: builders.githubUrl, x: builders.xUrl,
    },
  }).from(projects)
    .leftJoin(links, and(eq(links.projectId, projects.id), verifiedAttribution))
    .leftJoin(builders, and(eq(builders.id, links.builderId), publicAttribution))
    .where(and(eligible, inArray(projects.id, ids))) : []
  const byId = new Map(rows.map(row => [row.id, row]))
  return {
    projects: picks.flatMap<DiscoverProject>(({ id }) => {
      const row = byId.get(id)
      if (!row) return []
      const { builder, matches, ...project } = row
      if (!matches) return []
      return [{
        ...project, detailPath: '/product/' + row.slug,
        builder: builder && {
          id: builder.id, slug: builder.slug, name: builder.name, avatarUrl: builder.avatarUrl,
          profilePath: '/builder/' + builder.slug, imageClass: '',
          ...(home && { projectCount: projectCounts.get(builder.id) ?? 1 }),
        },
      }]
    }),
    hasMore: pool.length > picks.length,
    highlights: home ? {
      builders: authors.flatMap(({ id, projectIds }) => {
        const [main, ...rest] = projectIds.flatMap((projectId) => {
          const row = byId.get(projectId)
          // A project or credit can be withdrawn or reassigned between reads.
          if (row?.builder?.id !== id) return []
          const summary = {
            id: row.id, slug: row.slug, name: row.name, logo: row.logoUrl,
            coverUrl: row.coverUrl, tagline: row.tagline, category: row.category,
          }
          return [{ builder: row.builder, summary }]
        })
        if (!main) return []
        return [{
          ...main.builder, projectCount: projectCounts.get(id) ?? 1,
          tool: main.summary, others: rest.map(work => work.summary),
        }]
      }),
      recent: recent.flatMap(({ id, published }) => {
        const row = byId.get(id)
        return row ? [{ id, name: row.name, slug: row.slug, logo: row.logoUrl, description: row.tagline,
          date: new Date(published).toISOString().slice(0, 10) }] : []
      }),
    } : null,
  }
}

export function automatedTraffic(agent: string) {
  return !agent || /bot|crawler|spider|headless|playwright|puppeteer|selenium|lighthouse|curl|wget|python|test|preview|^node/i.test(agent)
}

export async function recordImpressions(db: Database, input: unknown, bucket: string) {
  const parsed = reportSchema.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const { session, ids } = parsed.data
  await consumeIpWindow(db, 'discover:' + bucket, new Date(), 60, 60)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('discover:' + session))
  const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  await db.delete(impressions).where(lte(impressions.seenAt, sql`unixepoch() - ${retention}`))
  await db.insert(impressions).select(db.select({
    sessionHash: sql`${digest}`.as('session_hash'),
    projectId: projects.id,
    seenAt: sql`unixepoch()`.as('seen_at'),
  }).from(projects).where(and(publishedProject, inArray(projects.id, ids)))).onConflictDoNothing()
}
