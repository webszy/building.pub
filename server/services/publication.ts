import { and, eq, exists, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Database } from '../database/client'
import { activeAccount } from './account-lifecycle'
import { publicationChanges as changes, projects, builders, projectBuilders } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { activeClaim, authorizedProfile, publishedProject, verifiedAttribution } from './projects'

const target = { kind: z.enum(['project', 'builder']), target: z.string().min(1).max(128), confirmed: z.literal(true) }
const text = (size: number) => z.string().trim().max(size).transform(value => value || null)
const schema = z.union([
  z.strictObject({ ...target, action: z.literal('edit'), name: z.string().trim().min(1).max(80), summary: text(140), description: text(2000) }),
  z.strictObject({ ...target, action: z.enum(['withdraw', 'restore']) }),
  z.strictObject({ ...target, action: z.enum(['approve', 'reject']), id: z.uuid() }),
])

// Restore only a previously reviewed withdrawal, never an unpublished draft.
function eligible(db: Database, item: Pick<typeof changes.$inferSelect, 'kind' | 'target' | 'operation'>) {
  const { kind, target, operation } = item
  const restore = operation === 'restore'
  const cleared = sql`not exists (select 1 from web_receipts where kind='removal' and decision='approved'
    and target_type=${kind} and target_id=${target})`
  const history = exists(db.select({ id: changes.id }).from(changes).where(and(
    eq(changes.target, target), eq(changes.kind, kind), eq(changes.operation, 'withdraw'), eq(changes.status, 'approved'),
  )))
  if (kind === 'project') {
    return db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, target),
      restore ? and(isNull(projects.publishedAt), history, cleared) : publishedProject))
  }
  const credit = db.select({ id: projects.id }).from(projectBuilders).innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(eq(projectBuilders.builderId, target), verifiedAttribution, publishedProject))
  return db.select({ id: builders.id }).from(builders).where(and(eq(builders.id, target), exists(credit), authorizedProfile,
    restore ? and(isNull(builders.publishedAt), history, cleared) : sql`${builders.publishedAt} <= unixepoch()`))
}

export async function publication(db: Database, actor: string, input: unknown, creator = false) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const data = parsed.data
  const { kind, target } = data
  if (creator && (!actor || (data.action !== 'edit' && data.action !== 'withdraw'))) throw new DirectoryError('FORBIDDEN')
  if (!('id' in data)) {
    const operation = data.action
    const claim = creator ? await activeClaim(db, kind, target, actor).get() : null
    if (creator && !claim) throw new DirectoryError('FORBIDDEN')
    const resource = eligible(db, { kind, target, operation })
    if (!await resource.get()) throw new DirectoryError('NOT_FOUND')
    const patch = data.action === 'edit' ? { name: data.name, summary: data.summary, description: data.description } : null
    if (patch) {
      const current = kind === 'project'
        ? await db.select({ name: projects.name, summary: projects.tagline, description: projects.description }).from(projects).where(eq(projects.id, target)).get()
        : await db.select({ name: builders.name, summary: builders.headline, description: builders.bio }).from(builders).where(eq(builders.id, target)).get()
      if (!current || (patch.name === current.name && patch.summary === current.summary && patch.description === current.description)) {
        throw new DirectoryError('INVALID_BODY')
      }
    }
    // Pin the precise grant and recheck both it and the visible target at insertion.
    const row = await db.insert(changes).select(db.select({
      id: sql`${crypto.randomUUID()}`.as('id'), claimId: sql`${claim?.id ?? null}`.as('claim_id'),
      kind: sql`${kind}`.as('kind'), target: sql`${target}`.as('target'), operation: sql`${operation}`.as('operation'),
      patch: sql`${patch && JSON.stringify(patch)}`.as('patch'), status: sql`'pending'`.as('status'),
      author: sql`${actor}`.as('author'), created: sql`unixepoch()`.as('created'),
      reviewer: sql`null`.as('reviewer'), reviewed: sql`null`.as('reviewed'), decisionId: sql`null`.as('decision_id'),
    }).from(resource.as('eligible')).where(claim ? exists(activeClaim(db, kind, target, actor, claim.id)) : activeAccount(db, actor, true)))
      .onConflictDoNothing().returning().get()
    if (!row) throw new DirectoryError('STALE_REVISION')
    return creator ? { id: row.id, kind, target, operation, status: row.status, created: row.created } : row
  }
  const pending = and(eq(changes.id, data.id), eq(changes.kind, kind), eq(changes.target, target), eq(changes.status, 'pending'))
  const row = await db.select().from(changes).where(pending).get()
  if (!row) throw new DirectoryError('NOT_PENDING')
  const reviewed = sql<number>`unixepoch()`
  if (data.action === 'reject') {
    const saved = await db.update(changes).set({ status: 'rejected', reviewer: actor, reviewed }).where(and(pending, activeAccount(db, actor, true))).returning().get()
    if (!saved) throw new DirectoryError('NOT_PENDING')
    return saved
  }
  if (row.claimId !== null && (row.operation === 'restore' || (actor === row.author && row.operation !== 'edit'))) {
    throw new DirectoryError('FORBIDDEN')
  }
  const authority = row.claimId === null ? isNull(changes.claimId) : and(
    eq(changes.claimId, row.claimId), eq(changes.author, row.author),
    exists(activeClaim(db, kind, target, row.author, row.claimId)),
  )
  // An action-specific marker gates the second statement even when a concurrent decision won.
  const decisionId = crypto.randomUUID()
  const decide = db.update(changes).set({ reviewer: actor, status: 'approved', reviewed, decisionId })
    .where(and(pending, activeAccount(db, actor, true), authority, exists(eligible(db, row)))).returning()
  const approved = exists(db.select({ id: changes.id }).from(changes).where(and(eq(changes.id, row.id), eq(changes.decisionId, decisionId))))
  const patch = row.patch
  const common = { updatedAt: new Date(), publishedAt: row.operation === 'withdraw' ? null : row.operation === 'restore' ? new Date() : undefined }
  const apply = kind === 'project'
    ? db.update(projects).set({ ...common, ...patch && { name: patch.name, tagline: patch.summary, description: patch.description } })
        .where(and(eq(projects.id, target), approved))
    : db.update(builders).set({ ...common, ...patch && { name: patch.name, headline: patch.summary, bio: patch.description } })
        .where(and(eq(builders.id, target), approved))
  const [[saved]] = await db.batch([decide, apply])
  if (!saved) throw new DirectoryError('STALE_REVISION')
  return saved
}
