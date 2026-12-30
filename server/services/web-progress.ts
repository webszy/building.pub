import { and, desc, eq, isNotNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Progress } from '../../shared/web-receipts'
import { PROJECT_DESCRIPTION_MAX, PROJECT_TAGLINE_MAX } from '../../shared/projects'
import type { Database } from '../database/client'
import { activeAccount } from './account-lifecycle'
import { agentJobs, builderSubmissions, projects, submissions, webReceipts as receipts } from '../database/schema'
import { DirectoryError } from '../utils/directory-error'
import { digest } from './agent/access'
import { getPublishedProjectBySlug } from './projects'
import { publicTarget } from './web-submissions'

type Receipt = typeof receipts.$inferSelect
const text = z.string().trim().min(1).max(2000)
const access = z.strictObject({
  id: z.string().max(80), code: z.string().max(128).optional(),
  action: z.enum(['read', 'withdraw', 'supplement']),
  revision: z.int().nonnegative().optional(), reply: text.optional(),
  tagline: text.max(PROJECT_TAGLINE_MAX).optional(), description: text.max(PROJECT_DESCRIPTION_MAX).optional(),
  headline: text.max(140).optional(), bio: text.optional(),
})
const adminAction = z.strictObject({
  id: z.uuid(), action: z.enum(['request', 'resolve', 'decline']), feedback: text, revision: z.int().optional(),
})

async function progress(db: Database, receipt: Receipt): Promise<Progress> {
  const { id, kind, decision, createdAt } = receipt
  const item: Progress = { id, kind, submittedAt: createdAt.toISOString(), revision: 0,
    status: decision ?? 'pending', feedback: receipt.feedback, publicPath: null, credited: null }
  if (decision) return item
  const request = kind === 'builder'
    ? await db.select().from(builderSubmissions).where(eq(builderSubmissions.id, id)).get()
    : await db.select().from(submissions).where(eq(submissions.id, id)).get()
  if (!request) throw new DirectoryError('NOT_FOUND')
  item.revision = request.revision
  item.feedback = request.followUp?.feedback ?? null
  item.status = request.followUp?.withdrawn ? 'withdrawn' : request.status
  if (item.status === 'pending' && item.feedback && !request.followUp?.reply) item.status = 'needs information'
  if (request.status !== 'approved') return item
  if ('builderId' in request && request.builderId) {
    const profile = await publicTarget(db, 'builder', request.builderId)
    if (profile) item.publicPath = '/builder/' + profile.slug
    const workId = request.projectId ?? (request.projectSubmissionId && (await db.select({ id: submissions.projectId })
      .from(submissions).where(and(eq(submissions.id, request.projectSubmissionId), eq(submissions.status, 'approved'))).get())?.id)
    item.credited = !!workId && await hasCredit(db, workId, request.builderId)
  } else if ('suggestedBuilderId' in request && request.projectId) {
    const work = await publicTarget(db, 'project', request.projectId)
    if (work) item.publicPath = '/product/' + work.slug
    if (request.suggestedBuilderId) item.credited = await hasCredit(db, request.projectId, request.suggestedBuilderId)
  }
  return item
}

async function hasCredit(db: Database, workId: string, builderId: string) {
  const work = await db.select({ slug: projects.slug }).from(projects).where(eq(projects.id, workId)).get()
  return !!work && !!(await getPublishedProjectBySlug(db, work.slug))?.builders.some(b => b.id === builderId)
}

export async function myReceipts(db: Database, owner: string | null) {
  if (!owner) throw new DirectoryError('UNAUTHORIZED')
  return db.select({ id: receipts.id, kind: receipts.kind, submittedAt: receipts.createdAt })
    .from(receipts).where(and(eq(receipts.owner, owner), activeAccount(db, owner))).orderBy(desc(receipts.createdAt), receipts.id)
}

export async function followReceipt(db: Database, owner: string | null, input: unknown) {
  const parsed = access.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const { id, code, action, revision, reply, ...edits } = parsed.data
  const hash = await digest(code ?? '')
  const receipt = await db.select().from(receipts).where(eq(receipts.id, id)).get()
  if (!receipt || (receipt.owner !== null ? receipt.owner !== owner : !code || receipt.codeHash !== hash)) {
    throw new DirectoryError('NOT_FOUND')
  }
  const authority = receipt.owner ? activeAccount(db, receipt.owner) : undefined
  if (action === 'read') return progress(db, receipt)
  if (revision === undefined) throw new DirectoryError('INVALID_BODY')
  if (receipt.decision) {
    if (action !== 'withdraw') throw new DirectoryError('INVALID_BODY')
    const saved = await db.update(receipts).set({ decision: 'withdrawn' })
      .where(and(eq(receipts.id, id), eq(receipts.decision, 'pending'), authority)).returning()
    if (!saved.length) throw new DirectoryError('NOT_PENDING')
  } else {
    const isBuilder = receipt.kind === 'builder'
    const table = isBuilder ? builderSubmissions : submissions
    const pending = and(authority, eq(table.id, id), eq(table.status, 'pending'), eq(table.revision, revision))
    const row = await db.select({ followUp: table.followUp }).from(table).where(pending).get()
    if (!row) throw new DirectoryError('STALE_REVISION')
    const followUp = row.followUp ?? {}
    const next = { revision: revision + 1 }
    if (action === 'withdraw') {
      const saved = await db.update(table).set({ ...next, status: 'rejected', followUp: { ...followUp, withdrawn: true } })
        .where(pending).returning({ id: table.id })
      if (!saved.length) throw new DirectoryError('STALE_REVISION')
    } else {
      if (!reply) throw new DirectoryError('INVALID_BODY')
      if (Object.keys(edits).length) {
        const allowed = isBuilder ? ['headline', 'bio'] : ['tagline', 'description']
        if (revision > 1000000 || receipt.kind === 'credit' || Object.keys(edits).some(key => !allowed.includes(key))) throw new DirectoryError('INVALID_BODY')
      }
      const fields = { ...next, followUp: { ...followUp, reply } }
      const saved = isBuilder
        ? await db.update(builderSubmissions).set({ ...fields, profile: sql`json_patch(profile, ${JSON.stringify(edits)})` })
          .where(pending).returning({ id: builderSubmissions.id })
        : await db.update(submissions).set({ ...fields, tagline: edits.tagline, description: edits.description })
          .where(pending).returning({ id: submissions.id })
      if (!saved.length) throw new DirectoryError('STALE_REVISION')
    }
  }
  return progress(db, { ...receipt, decision: receipt.decision ? 'withdrawn' : null })
}

// Admin-only. Credential hashes and payload digests must never reach any browser.
export async function reviewContext(db: Database) {
  const { id, batchId, kind, relationship, contact, openSource, targetType, targetId, reason, sourceUrl, decision } = receipts
  const web = await db.select({ id, batchId, kind, relationship, contact, openSource, targetType, targetId, reason, sourceUrl, decision })
    .from(receipts).orderBy(desc(receipts.createdAt))
  const jobs = await db.select({ id: agentJobs.id, batchId: agentJobs.batchId, paired: agentJobs.builderResultId })
    .from(agentJobs).where(isNotNull(agentJobs.commitId))
  const agents = jobs.flatMap(({ id, batchId, paired }) => paired
    ? [{ id, batchId }, { id: paired, batchId }]
    : [{ id, batchId }])
  return { web, agents }
}

export async function reviewFollowUp(db: Database, reviewer: string, input: unknown) {
  const parsed = adminAction.safeParse(input)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const { id, action, feedback, revision } = parsed.data
  if (action !== 'request') {
    const saved = await db.update(receipts).set({
      decision: action === 'resolve' ? 'approved' : 'rejected', reviewedBy: reviewer, feedback,
    }).where(and(eq(receipts.id, id), eq(receipts.decision, 'pending'), activeAccount(db, reviewer, true))).returning({ id: receipts.id })
    if (!saved.length) throw new DirectoryError('NOT_PENDING')
    return
  }
  const receipt = await db.select().from(receipts).where(eq(receipts.id, id)).get()
  if (!receipt || receipt.decision || revision === undefined) throw new DirectoryError('INVALID_BODY')
  const table = receipt.kind === 'builder' ? builderSubmissions : submissions
  const saved = await db.update(table).set({ followUp: { feedback }, revision: revision + 1 })
    .where(and(activeAccount(db, reviewer, true), eq(table.id, id), eq(table.status, 'pending'), eq(table.revision, revision))).returning({ id: table.id })
  if (!saved.length) throw new DirectoryError('STALE_REVISION')
}
