import { and, count, eq, exists, gte, lte, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { projectIdPattern, publicPageKinds } from '../../shared/discover'
import type { Database } from '../database/client'
import { projects, builders, projectBuilders, submissions, builderSubmissions, discoveryEvents as events,
  discoverImpressions as impressions, publicationChanges } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { digest } from './agent/access'
import { publicAttribution, publishedProject } from './projects'
import { consumeIpWindow } from './submissions'

const key = z.string().regex(projectIdPattern)
const eventFields = { analytics: z.literal(true), session: z.uuidv4(), id: z.uuidv4() }
const report = z.union([z.strictObject({
  ...eventFields, resource: key,
  kind: z.enum(['project_card_click', 'project_view', 'builder_view', 'outbound_click']),
  source: z.enum(['discover', 'directory', 'project', 'builder', 'search', 'direct', 'home']),
  via: key.optional(),
}), z.strictObject({
  ...eventFields, kind: z.literal('page_view'), resource: z.enum(publicPageKinds), source: z.literal('direct'),
})])

export async function purgeActivity(db: Database) {
  const cutoff = sql`unixepoch() - 2592000`
  await db.batch([db.delete(events).where(lte(events.occurred, cutoff)), db.delete(impressions).where(lte(impressions.seenAt, cutoff))])
}

// A report carries one action, never a counter, destination URL, timestamp or user identifier.
export async function recordAction(db: Database, input: unknown, bucket: string) {
  const parsed = report.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const { id, kind, source, resource, session } = parsed.data
  if ((kind === 'project_card_click' && source !== 'discover')
    || (kind === 'outbound_click' && !['directory', 'project'].includes(source))) throw new DirectoryError('INVALID_BODY')
  await consumeIpWindow(db, 'activity:' + bucket, new Date(), 120, 60)
  const hash = await digest('discover:' + session)
  await purgeActivity(db)
  if (parsed.data.kind === 'page_view') {
    await db.insert(events).values({ id, sessionHash: hash, kind, resource, source }).onConflictDoNothing()
    return
  }
  const { via } = parsed.data
  const link = (builder: string, project?: string) => db.select({ id: projects.id }).from(projectBuilders)
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId)).innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .where(and(publicAttribution, eq(builders.id, builder), project ? eq(projects.id, project) : undefined))
  // Capture whether another public work was available at this visit. Later changes must not rewrite the denominator.
  const peer = db.select({ id: projects.id }).from(projectBuilders)
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId)).innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .where(and(publicAttribution, eq(builders.id, resource), ne(projects.id, via ?? '')))
  const eligible = kind === 'builder_view' ? link(resource) : db.select({ id: projects.id }).from(projects)
    .where(and(publishedProject, eq(projects.id, resource), kind === 'outbound_click' ? sql`length(${projects.websiteUrl}) > 0` : undefined))
  const verifiedVia = via && kind === 'builder_view' && source === 'project'
    ? sql`case when ${exists(link(resource, via))} and ${exists(peer)} then ${via} end`
    : via && kind === 'project_view' && source === 'builder'
      ? sql`case when ${exists(link(via, resource))} then ${via} end` : sql`null`
  await db.run(sql`insert into discovery_events(id,session_hash,kind,resource,source,via)
    select ${id},${hash},${kind},${resource},${source},${verifiedVia}
    where ${exists(eligible)} on conflict(id) do nothing`)
}

export async function activitySummary(db: Database, days: 7 | 30) {
  await purgeActivity(db)
  const start = Math.floor(Date.now() / 1000) - days * 86400
  const since = new Date(start * 1000)
  function reviews(table: typeof submissions | typeof builderSubmissions) {
    return db.select({
      received: sql<number>`count(*) filter(where ${table.submittedAt} >= ${start})`,
      approved: sql<number>`count(*) filter(where ${table.status}='approved' and ${table.reviewedAt} >= ${start})`,
      rejected: sql<number>`count(*) filter(where ${table.status}='rejected' and ${table.reviewedAt} >= ${start})`,
      pending: sql<number>`count(*) filter(where ${table.status}='pending')`,
    }).from(table).get()
  }
  const restored = db.select({ id: publicationChanges.id }).from(publicationChanges).where(and(
    eq(publicationChanges.target, projects.id), eq(publicationChanges.kind, 'project'),
    eq(publicationChanges.operation, 'restore'), eq(publicationChanges.status, 'approved')))
  const [works, authors, exposure, actions, projectReviews, builderReviews] = await Promise.all([
    db.select({ name: projects.name, slug: projects.slug, published: projects.publishedAt,
      restored: sql<number>`${exists(restored)}`, first: sql<number | null>`min(${impressions.seenAt})` })
      .from(projects).leftJoin(impressions, and(eq(impressions.projectId, projects.id), gte(impressions.seenAt, start),
        sql`${impressions.seenAt} >= ${projects.publishedAt}`)).where(publishedProject).groupBy(projects.id),
    db.select({ total: sql<number>`count(distinct ${builders.id})` }).from(builders)
      .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id)).innerJoin(projects, eq(projects.id, projectBuilders.projectId))
      .where(publicAttribution).get(),
    db.select({ total: count() }).from(impressions).where(gte(impressions.seenAt, start)).get(),
    db.select({ kind: events.kind, total: count() }).from(events).where(gte(events.occurred, start)).groupBy(events.kind),
    reviews(submissions), reviews(builderSubmissions),
  ])
  // Server insertion order breaks ties within a second. Only a same-session ordered path qualifies.
  const ratios = await db.get<{ outboundBase: number, outbound: number, crossBase: number, crossed: number }>(sql`
    with activity as (select rowid as seq, * from discovery_events where occurred >= ${start}),
    visits as (select * from activity where kind='project_view'),
    entrants as (select * from visits where source='discover'),
    authors as (select b.* from activity b where b.kind='builder_view' and b.source='project' and b.via is not null
      and exists(select 1 from visits a where a.session_hash=b.session_hash and a.resource=b.via and a.seq<b.seq))
    select (select count(distinct session_hash) from entrants) as outboundBase,
    (select count(distinct a.session_hash) from entrants a join activity b on b.session_hash=a.session_hash
      and b.kind='outbound_click' and b.source='project' and b.resource=a.resource and b.seq>a.seq) as outbound,
    (select count(distinct session_hash) from authors) as crossBase,
    (select count(distinct a.session_hash) from authors a join visits b on b.session_hash=a.session_hash
      and b.source='builder' and b.via=a.resource and b.resource<>a.via and b.seq>a.seq) as crossed`)
  return {
    days, since: since.toISOString(), projects: works.length, builders: authors?.total ?? 0,
    projectReviews, builderReviews, impressions: exposure?.total ?? 0,
    actions: Object.fromEntries(actions.map(row => [row.kind, row.total])) as Record<string, number>,
    covered: works.filter(row => row.first !== null).length, ratios,
    first: works.filter(row => !row.restored && row.published! >= since).map(row => ({
      name: row.name, slug: row.slug, seconds: row.first === null ? null : row.first - row.published!.getTime() / 1000,
    })),
  }
}
