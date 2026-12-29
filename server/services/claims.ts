import { and, desc, eq, exists, inArray, isNull, ne, notExists, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'
import { isContactSourceUrl } from '../../shared/submission-email'
import type { Database } from '../database/client'
import { claimRequests as claims, builders, projectBuilders, projects, publicationChanges as changes, users } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { publishedProject, publicAttribution } from './projects'
import { publication } from './publication'
import { consumeIpWindow } from './submissions'

const statuses = ['pending', 'needs_info', 'approved', 'rejected', 'revoked'] as const
const confirmed = { confirmed: z.literal(true) }
const version = { ...confirmed, id: z.uuidv4(), revision: z.int().nonnegative() }
const proof = {
  sourceUrl: z.string().startsWith('https://').refine(isContactSourceUrl),
  evidence: z.string().trim().min(10).max(2000),
}
const application = z.discriminatedUnion('action', [
  z.strictObject({ ...confirmed, ...proof, action: z.literal('claim'), kind: z.enum(['project', 'builder']), target: z.string().min(1).max(128) }),
  z.strictObject({ ...version, ...proof, action: z.literal('supplement') }),
  z.strictObject({ ...version, action: z.literal('release') }),
])
const decision = z.strictObject({
  ...version, action: z.enum(['approve', 'reject', 'request', 'revoke']),
  feedback: z.string().trim().max(2000).optional(), note: z.string().trim().max(2000).optional(),
})
const active = (db: Database, id: string, admin = false) => exists(db.select({ id: users.id }).from(users)
  .where(and(eq(users.id, id), isNull(users.disabledAt), admin ? eq(users.role, 'admin') : undefined)))
const current = (value: z.infer<typeof decision> | { id: string, revision: number }) =>
  and(eq(claims.id, value.id), eq(claims.revision, value.revision))
const increment = sql<number>`revision + 1`
const now = sql<number>`unixepoch()`

function visible(db: Database, projectId: string | null, builderId: string | null) {
  return projectId
    ? exists(db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), publishedProject)))
    : exists(db.select({ id: builders.id }).from(builders)
        .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
        .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
        .where(and(eq(builders.id, builderId!), publicAttribution)))
}

function requireSaved(row?: { id: string }) {
  if (!row) throw new DirectoryError('STALE_REVISION')
  return row
}

async function revoke(db: Database, actor: string, input: { id: string, revision: number }, admin: boolean, feedback?: string) {
  const release = db.update(claims).set({
    status: 'revoked', revision: increment, revokedBy: actor, revoked: now, feedback: feedback || null,
  }).where(and(current(input), eq(claims.status, 'approved'), active(db, actor, admin),
    admin ? undefined : eq(claims.userId, actor))).returning({ id: claims.id })
  // Never cancel someone else's pending work on a failed release attempt.
  const cancelled = db.update(changes).set({ status: 'rejected', reviewed: now, reviewer: actor })
    .where(and(eq(changes.claimId, input.id), eq(changes.status, 'pending'),
      exists(db.select({ id: claims.id }).from(claims).where(and(eq(claims.id, input.id), eq(claims.status, 'revoked'))))))
  const [[saved]] = await db.batch([release, cancelled])
  return requireSaved(saved)
}

export async function manage(db: Database, actor: string, input: unknown) {
  if (input && typeof input === 'object' && 'action' in input && (input.action === 'edit' || input.action === 'withdraw')) {
    const row = await publication(db, actor, input, true)
    return { id: row.id }
  }
  const parsed = application.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const data = parsed.data
  if (data.action === 'release') return revoke(db, actor, data, false)
  if (data.action === 'supplement') {
    const [saved] = await db.update(claims).set({
      status: 'pending', evidence: data.evidence, sourceUrl: data.sourceUrl, revision: increment,
    }).where(and(current(data), eq(claims.status, 'needs_info'), eq(claims.userId, actor), active(db, actor)))
      .returning({ id: claims.id })
    return requireSaved(saved)
  }

  const projectId = data.kind === 'project' ? data.target : null
  const builderId = data.kind === 'builder' ? data.target : null
  const matching = and(eq(claims.userId, actor),
    projectId ? eq(claims.projectId, projectId) : eq(claims.builderId, builderId!))
  const open = () => db.select({ id: claims.id }).from(claims)
    .where(and(matching, inArray(claims.status, ['pending', 'needs_info']), active(db, actor))).get()
  const prior = await open()
  if (prior) return prior
  await consumeIpWindow(db, 'claim:' + actor, new Date(), 10, 3600)
  const eligible = visible(db, projectId, builderId)
  const unowned = notExists(db.select({ id: claims.id }).from(claims)
    .where(and(matching, eq(claims.status, 'approved'))))
  const id = crypto.randomUUID()
  await db.run(sql`insert into claim_requests (id, user_id, project_id, builder_id, evidence, source_url)
    select ${id}, ${actor}, ${projectId}, ${builderId}, ${data.evidence}, ${data.sourceUrl}
    where ${active(db, actor)} and ${eligible} and ${unowned} on conflict do nothing`)
  const saved = await open()
  if (!saved) throw new DirectoryError('NOT_FOUND')
  return saved
}

export async function decideClaim(db: Database, actor: string, input: unknown) {
  const parsed = decision.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const data = parsed.data
  if (data.action === 'revoke') return revoke(db, actor, data, true, data.feedback)
  if (data.action === 'request' && !data.feedback) throw new DirectoryError('INVALID_BODY')
  const row = await db.select().from(claims).where(current(data)).get()
  if (!row) throw new DirectoryError('STALE_REVISION')
  if (actor === row.userId) throw new DirectoryError('FORBIDDEN')
  const status = data.action === 'approve' ? 'approved' : data.action === 'request' ? 'needs_info' : 'rejected'
  try {
    const [saved] = await db.update(claims).set({
      status, revision: increment, reviewer: actor, reviewed: now,
      feedback: data.feedback || null, note: data.note || null,
    }).where(and(current(data), active(db, actor, true),
      data.action === 'reject' ? inArray(claims.status, ['pending', 'needs_info']) : eq(claims.status, 'pending'),
      status === 'approved' ? and(active(db, row.userId), visible(db, row.projectId, row.builderId)) : undefined))
      .returning({ id: claims.id })
    return requireSaved(saved)
  } catch (error) {
    // Partial unique indexes arbitrate simultaneous awards and competing applicants.
    if (error instanceof Error && /unique constraint failed: claim_requests/i.test(String(error.cause ?? error))) {
      throw new DirectoryError('STALE_REVISION')
    }
    throw error
  }
}

const fields = {
  id: claims.id, kind: sql<'project' | 'builder'>`case when ${claims.projectId} is null then 'builder' else 'project' end`,
  target: sql<string>`coalesce(${claims.projectId}, ${claims.builderId})`,
  name: sql<string>`coalesce(${projects.name}, ${builders.name})`,
  slug: sql<string>`coalesce(${projects.slug}, ${builders.slug})`,
  status: claims.status, revision: claims.revision, feedback: claims.feedback, created: claims.created,
}

export async function myManagement(db: Database, actor: string) {
  const eligible = exists(db.select({ id: projectBuilders.projectId }).from(projectBuilders)
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(eq(projectBuilders.builderId, builders.id), publicAttribution)))
  const rows = await db.select({ ...fields,
    summary: sql<string | null>`coalesce(${projects.tagline}, ${builders.headline})`,
    description: sql<string | null>`coalesce(${projects.description}, ${builders.bio})`,
    published: sql<number>`case when ${publishedProject} or ${eligible} then 1 else 0 end`,
  }).from(claims).leftJoin(projects, eq(projects.id, claims.projectId)).leftJoin(builders, eq(builders.id, claims.builderId))
    .where(and(eq(claims.userId, actor), active(db, actor))).orderBy(desc(claims.created))
  const resources = rows.filter(r => r.status === 'approved').map(r => ({
    id: r.target, claimId: r.id, kind: r.kind, name: r.name, slug: r.slug, summary: r.summary,
    description: r.description, published: !!r.published,
  }))
  const history = rows.map(({ id, kind, target, name, slug, status, revision, feedback, created, published }) => ({
    id, kind, target, name: published || status === 'approved' ? name : 'Unavailable',
    slug: published || status === 'approved' ? slug : '', status, revision, feedback, created,
  }))
  const { id, kind, target, operation, status, created } = changes
  const requests = await db.select({ id, kind, target, operation, status, created }).from(changes)
    .innerJoin(claims, eq(changes.claimId, claims.id)).where(and(eq(claims.userId, actor), active(db, actor))).orderBy(desc(created))
  return { resources, claims: history, changes: requests }
}

export async function listClaims(db: Database, query: unknown) {
  const parsed = z.strictObject({ status: z.enum(statuses).optional(), page: z.coerce.number().int().min(1).max(10000).default(1) }).safeParse(query)
  if (!parsed.success) throw new DirectoryError('INVALID_QUERY')
  const { status, page } = parsed.data
  const grant = alias(claims, 'grant_row')
  const occupied = exists(db.select({ id: grant.id }).from(grant).where(and(eq(grant.status, 'approved'), ne(grant.id, claims.id),
    or(eq(grant.projectId, claims.projectId), eq(grant.builderId, claims.builderId)))))
  const rows = await db.select({ ...fields, userId: claims.userId, sourceUrl: claims.sourceUrl, evidence: claims.evidence,
    note: claims.note, occupied: sql<number>`${occupied}`,
  }).from(claims).leftJoin(projects, eq(projects.id, claims.projectId)).leftJoin(builders, eq(builders.id, claims.builderId))
    .where(status ? eq(claims.status, status) : inArray(claims.status, ['pending', 'needs_info', 'approved']))
    .orderBy(desc(claims.created), claims.id).limit(21).offset((page - 1) * 20)
  return { claims: rows.slice(0, 20).map(r => ({ ...r, occupied: !!r.occupied })), hasMore: rows.length > 20 }
}
