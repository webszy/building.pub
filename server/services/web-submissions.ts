import { and, asc, eq, exists, sql } from 'drizzle-orm'
import { z } from 'zod'
import { parseHttpUrl, parseSubmissionBody } from '../../shared/submissions'
import type { Acceptance } from '../../shared/web-receipts'
import type { Database } from '../database/client'
import { activeAccount } from './account-lifecycle'
import { builders, builderSubmissions, projects, projectBuilders, submissions, webReceipts } from '../database/schema'
import { DirectoryError, directoryErrorFromDatabase } from '../utils/directory-error'
import { digest } from './agent/access'
import { exactProject } from './agent/catalog'
import { prepareBuilderSubmission } from './builder-submissions'
import { getPublishedProjectBySlug, publicAttribution, publicCredit, publishedProject } from './projects'
import { createSubmission, editableProject, insertReceipts, publicProfile, submissionWindows } from './submissions'

const id = z.string().regex(/^[\w.-]{1,128}$/)
const url = z.string().trim().refine(value => !!parseHttpUrl(value))
const note = z.string().trim().min(1).max(2000)
const evidence = { evidence: z.string().trim().min(1).max(500), evidenceUrl: url }
const authorSchema = z.union([
  z.strictObject({ ...evidence, builderId: id }),
  z.strictObject({ ...evidence, profile: z.record(z.string(), z.unknown()).refine(publicProfile), sourceUrl: url }),
])
const schema = z.strictObject({
  batchId: z.uuidv4(), codes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(2),
  relationship: z.enum(['creator', 'recommender']),
  adultTermsAccepted: z.literal(true).optional(),
  contact: z.email().max(254).optional(),
  project: z.record(z.string(), z.unknown()).refine(editableProject).optional(),
  openSource: z.boolean().optional(),
  projectId: id.optional(), author: authorSchema.optional(),
  change: z.strictObject({ action: z.enum(['update', 'removal']), targetType: z.enum(['project', 'builder', 'credit']),
    targetId: id, reason: note, sourceUrl: url }).optional(),
})

export async function publicMatch(db: Database, value: unknown) {
  const parsed = parseSubmissionBody({ projectUrl: value })
  if (!parsed.ok) throw new DirectoryError('INVALID_URL')
  return await exactProject(db, parsed.projectUrl) ?? null
}

export async function selectedWork(db: Database, key: unknown) {
  const parsed = id.safeParse(key)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  const target = await publicWork(db, parsed.data)
  return target ? getPublishedProjectBySlug(db, target.slug) : null
}

async function publicWork(db: Database, key: string) {
  return db.select({ id: projects.id, slug: projects.slug, url: projects.websiteUrl, normalized: projects.normalizedUrl })
    .from(projects).where(and(eq(projects.id, key), publishedProject)).get()
}

export async function publicTarget(db: Database, type: 'project' | 'builder' | 'credit', key: string) {
  if (type === 'project') return publicWork(db, key)
  if (type === 'credit') return db.select({ id: projectBuilders.creditId, slug: projects.slug }).from(projectBuilders)
    .innerJoin(builders, eq(builders.id, projectBuilders.builderId))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(eq(projectBuilders.creditId, key), publicCredit)).get()
  return db.select({ id: builders.id, slug: builders.slug }).from(builders)
    .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
    .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
    .where(and(eq(builders.id, key), publicAttribution)).get()
}

export async function prepareCredit(db: Database, projectId: string, candidate:
  { evidence: string } & ({ builderId: string } | { profile: unknown, sourceUrl: string }), now: Date, owner: string | null, jobId?: string) {
  const work = await publicWork(db, projectId)
  if (!work) throw new DirectoryError('NO_PUBLIC_PROJECT')
  // Re-evaluate inside the write batch. Web and queued recommendations for
  // the same work compete for one credit, even across the two review tables.
  const eligible = db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), publishedProject, sql`
    not exists (select 1 from project_builders where project_id = ${projectId} and verified_at is not null)
    and not exists (select 1 from submissions where project_id = ${projectId} and status = 'pending')
    and not exists (select 1 from builder_submissions where project_id = ${projectId} and status = 'pending')
    and not exists (select 1 from agent_jobs j where j.credit = ${'work:' + projectId} and j.id != ${jobId ?? ''}
      and j.state in ('unsent','queued','succeeded')
      and not exists (select 1 from submissions s where s.id = j.id and s.status = 'rejected')
      and not exists (select 1 from builder_submissions b where b.id = j.id and b.status = 'rejected'))
    and not exists (select 1 from agent_jobs j join submissions s on j.credit = 'request:' || s.id
      where s.project_id = ${projectId} and s.status = 'approved'
      and not exists (select 1 from builder_submissions b where b.status = 'rejected'
        and (b.id = j.id or b.id = s.builder_receipt_id or b.id = j.builder_result_id)))`))
  if (!await eligible.get()) throw new DirectoryError('BUILDER_CONFLICT')
  const guard = exists(eligible)
  if ('profile' in candidate) {
    const builder = await prepareBuilderSubmission(db, { ...candidate, projectId }, now, owner)
    return { builder, guard }
  }
  if (!await publicTarget(db, 'builder', candidate.builderId) || candidate.evidence.length > 2000) {
    throw new DirectoryError('INVALID_BODY')
  }
  return { guard, project: {
    id: crypto.randomUUID(), status: 'pending' as const, url: work.url, normalizedUrl: work.normalized,
    projectId, suggestedBuilderId: candidate.builderId, submittedAt: now, submittedBy: owner, evidence: candidate.evidence,
  } }
}

export async function submitWeb(db: Database, owner: string | null, raw: unknown, bucket: string): Promise<Acceptance> {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new DirectoryError('INVALID_BODY')
  // Consent is checked per request and is never part of a saved draft or replay fingerprint.
  const { codes, adultTermsAccepted, ...data } = parsed.data
  if (!data.change && adultTermsAccepted !== true) throw new DirectoryError('INVALID_BODY')
  const { batchId, project, projectId, author, change, contact, relationship, openSource } = data
  const joint = project && author && 'profile' in author
  if ([project, projectId, change].filter(Boolean).length !== 1 || (change && author)
    || (!project && openSource !== undefined) || (projectId && !author)
    || codes.length !== (owner ? 0 : joint ? 2 : 1) || new Set(codes).size !== codes.length) {
    throw new DirectoryError('INVALID_BODY')
  }
  if (author && 'profile' in author && (typeof author.profile.headline !== 'string' || !author.profile.headline.trim())) {
    throw new DirectoryError('INVALID_BODY')
  }
  const hashes = await Promise.all(codes.map(code => digest(code)))
  const fingerprint = await digest(JSON.stringify([owner, hashes, data]))
  const now = new Date()
  type Row = typeof webReceipts.$inferInsert
  const row = (id: string, kind: Row['kind'], position = 0): Row => ({
    id, kind, position, batchId, fingerprint, owner, codeHash: hashes[position] ?? null,
    relationship, contact, createdAt: now, openSource: kind === 'project' ? openSource : undefined,
  })
  const accepted = (rows: Row[], replay: boolean) => ({
    guest: !owner, replay,
    receipts: rows.map(item => ({ kind: item.kind, id: item.id, submittedAt: item.createdAt.toISOString() })),
  })
  const previous = async () => {
    const rows = await db.select().from(webReceipts).where(and(eq(webReceipts.batchId, batchId), owner ? activeAccount(db, owner) : undefined)).orderBy(asc(webReceipts.position))
    if (!rows.length) return null
    if (rows.some(item => item.detached || item.fingerprint !== fingerprint || item.owner !== owner)) throw new DirectoryError('STALE_REVISION')
    return accepted(rows, true)
  }
  const replay = await previous()
  if (replay) return replay
  try {
    if (change) {
      const { action, ...fields } = change
      if (fields.targetType === 'credit' && action !== 'removal') throw new DirectoryError('INVALID_BODY')
      if (!await publicTarget(db, fields.targetType, fields.targetId)) throw new DirectoryError('NOT_FOUND')
      const receipt = { ...row(crypto.randomUUID(), action), ...fields, decision: 'pending' as const }
      await db.batch([insertReceipts(db, [receipt]), ...submissionWindows(db, bucket, now, false)])
      return accepted([receipt], false)
    }

    const candidate = author && { ...author, evidence: author.evidenceUrl + '\n' + author.evidence }
    if (project) {
      const body = parseSubmissionBody(project)
      if (!body.ok || !body.project) throw new DirectoryError(body.ok ? 'INVALID_PROJECT' : body.code)
      let rows: Row[] = []
      await createSubmission(db, {
        projectUrl: body.projectUrl, project: body.project, author: candidate, submittedBy: owner ?? undefined,
        now, bucketKey: bucket,
        track(id, builderId) {
          rows = [row(id, 'project')]
          if (builderId) rows.push(row(builderId, 'builder', 1))
          return rows
        },
      })
      return accepted(rows, false)
    }
    if (!candidate) throw new DirectoryError('INVALID_BODY')
    const prepared = await prepareCredit(db, projectId!, candidate, now, owner)
    const receipt = prepared.builder ? row(prepared.builder.id, 'builder') : row(prepared.project.id, 'credit')
    const id = sql<string>`case when ${prepared.guard} then ${receipt.id} end`
    const insert = prepared.builder ? db.insert(builderSubmissions).values({ ...prepared.builder, id })
      : db.insert(submissions).values({ ...prepared.project, id })
    await db.batch([insert, insertReceipts(db, [receipt]), ...submissionWindows(db, bucket, now, !prepared.builder)])
    return accepted([receipt], false)
  } catch (error) {
    // A concurrent replay can lose either the batch key or an entity uniqueness race.
    const existing = await previous()
    if (existing) return existing
    throw directoryErrorFromDatabase(error, 'INVALID_BODY')
  }
}
