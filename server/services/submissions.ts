import { and, asc, count, desc, eq, gte, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { projects, submissionRateLimits, submissions } from '../database/schema'
import {
  normalizeProjectUrl,
  ProjectUrlError,
  submissionStatuses,
  type SubmissionStatus,
} from '../../shared/projects'
import {
  SUBMISSION_GLOBAL_LIMIT,
  SUBMISSION_GLOBAL_WINDOW_SECONDS,
  SUBMISSION_IP_LIMIT,
  SUBMISSION_IP_WINDOW_SECONDS,
  SUBMISSION_URL_MAX,
  type ProjectDraft,
  type SubmissionListData,
  type SubmissionPublic,
  type SubmissionProjectDetails,
  type SubmissionReceipt,
} from '../../shared/submissions'
import { DirectoryError, directoryErrorFromDatabase } from '../utils/directory-error'

function asStatus(value: string): SubmissionStatus {
  if (!(submissionStatuses as readonly string[]).includes(value)) {
    throw new DirectoryError('INTERNAL_ERROR')
  }
  return value as SubmissionStatus
}

function toPublic(row: typeof submissions.$inferSelect): SubmissionPublic {
  return {
    id: row.id,
    url: row.url,
    normalizedUrl: row.normalizedUrl,
    status: asStatus(row.status),
    projectId: row.projectId,
    submittedAt: row.submittedAt.toISOString(),
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewedBy: row.reviewedBy,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    logoUrl: row.logoUrl,
    previewImageUrl: row.previewImageUrl,
    category: row.category,
    stage: row.stage,
  }
}

async function consumeIpWindow(database: Database, bucketKey: string, now: Date) {
  const nowSeconds = Math.floor(now.getTime() / 1000)
  const cutoff = nowSeconds - SUBMISSION_IP_WINDOW_SECONDS
  const rows = await database
    .insert(submissionRateLimits)
    .values({
      bucketKey,
      windowStartedAt: nowSeconds,
      attemptCount: 1,
    })
    .onConflictDoUpdate({
      target: submissionRateLimits.bucketKey,
      set: {
        attemptCount: sql`case when ${submissionRateLimits.windowStartedAt} <= ${cutoff} then 1 else ${submissionRateLimits.attemptCount} + 1 end`,
        windowStartedAt: sql`case when ${submissionRateLimits.windowStartedAt} <= ${cutoff} then ${nowSeconds} else ${submissionRateLimits.windowStartedAt} end`,
      },
    })
    .returning({ attemptCount: submissionRateLimits.attemptCount })

  if (Number(rows[0]?.attemptCount ?? 0) > SUBMISSION_IP_LIMIT) {
    throw new DirectoryError('RATE_LIMITED')
  }
}

export async function createSubmission(
  database: Database,
  input: { projectUrl: string, project?: SubmissionProjectDetails, bucketKey: string, now: Date },
): Promise<SubmissionReceipt> {
  let normalizedUrl: string
  try {
    normalizedUrl = normalizeProjectUrl(input.projectUrl)
  }
  catch (error) {
    if (error instanceof ProjectUrlError) throw new DirectoryError('INVALID_URL')
    throw error
  }
  if (input.projectUrl.length > SUBMISSION_URL_MAX || normalizedUrl.length > SUBMISSION_URL_MAX) {
    throw new DirectoryError('INVALID_URL')
  }

  await consumeIpWindow(database, input.bucketKey, input.now)

  const hourAgo = new Date(input.now.getTime() - SUBMISSION_GLOBAL_WINDOW_SECONDS * 1000)
  const recent = await database
    .select({ total: count() })
    .from(submissions)
    .where(gte(submissions.submittedAt, hourAgo))
  if (Number(recent[0]?.total ?? 0) >= SUBMISSION_GLOBAL_LIMIT) {
    throw new DirectoryError('RATE_LIMITED')
  }

  const existingProject = await database
    .select({ publishedAt: projects.publishedAt })
    .from(projects)
    .where(eq(projects.normalizedUrl, normalizedUrl))
    .limit(1)
  if (existingProject[0]?.publishedAt) throw new DirectoryError('ALREADY_PUBLISHED')
  if (existingProject[0]) throw new DirectoryError('URL_TAKEN')

  const pending = await database
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.normalizedUrl, normalizedUrl), eq(submissions.status, 'pending')))
    .limit(1)
  if (pending[0]) throw new DirectoryError('ALREADY_PENDING')

  const id = crypto.randomUUID()
  try {
    await database.insert(submissions).values({
      id,
      url: input.projectUrl,
      normalizedUrl,
      name: input.project?.name ?? null,
      tagline: input.project?.tagline ?? null,
      description: input.project?.description ?? null,
      logoUrl: input.project?.logoUrl ?? null,
      previewImageUrl: input.project?.previewImageUrl ?? null,
      category: input.project?.category ?? null,
      stage: input.project?.stage ?? null,
      status: 'pending',
      projectId: null,
      reviewedBy: null,
      reviewNote: null,
      submittedAt: input.now,
      reviewedAt: null,
    })
  }
  catch (error) {
    const mapped = directoryErrorFromDatabase(error, 'INVALID_URL')
    if (mapped.code === 'ALREADY_PENDING') throw mapped
    throw error
  }

  return {
    id,
    status: 'pending' as const,
    submittedAt: input.now.toISOString(),
  }
}

export async function listSubmissions(
  database: Database,
  query: { page: number, pageSize: number, status: SubmissionStatus },
): Promise<SubmissionListData> {
  const where = eq(submissions.status, query.status)
  const [rows, totalRows, grouped] = await Promise.all([
    database
      .select()
      .from(submissions)
      .where(where)
      .orderBy(desc(submissions.submittedAt), asc(submissions.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    database.select({ total: count() }).from(submissions).where(where),
    database
      .select({ status: submissions.status, total: count() })
      .from(submissions)
      .groupBy(submissions.status),
  ])
  const total = Number(totalRows[0]?.total ?? 0)
  const counts: Record<SubmissionStatus, number> = { pending: 0, approved: 0, rejected: 0 }
  for (const row of grouped) counts[asStatus(row.status)] = Number(row.total ?? 0)

  return {
    submissions: rows.map(toPublic),
    page: query.page,
    pageSize: query.pageSize,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / query.pageSize),
    counts,
  }
}

export async function getSubmission(database: Database, id: string): Promise<SubmissionPublic> {
  const rows = await database.select().from(submissions).where(eq(submissions.id, id)).limit(1)
  const row = rows[0]
  if (!row) throw new DirectoryError('NOT_FOUND')
  return toPublic(row)
}

export async function approveSubmission(
  database: Database,
  input: { submissionId: string, reviewerId: string, draft: ProjectDraft, now: Date },
) {
  if (input.reviewerId.length < 1 || input.reviewerId.length > 200) {
    throw new DirectoryError('INTERNAL_ERROR')
  }

  const currentRows = await database
    .select({ id: submissions.id, status: submissions.status })
    .from(submissions)
    .where(eq(submissions.id, input.submissionId))
    .limit(1)
  const current = currentRows[0]
  if (!current) throw new DirectoryError('NOT_FOUND')
  if (current.status !== 'pending') throw new DirectoryError('NOT_PENDING')

  const slugOwner = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.slug, input.draft.slug))
    .limit(1)
  if (slugOwner[0]) throw new DirectoryError('SLUG_TAKEN')

  const urlOwner = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.normalizedUrl, input.draft.normalizedUrl))
    .limit(1)
  if (urlOwner[0]) throw new DirectoryError('URL_TAKEN')

  const projectId = crypto.randomUUID()
  const draft = input.draft
  const seconds = Math.floor(input.now.getTime() / 1000)
  try {
    await database.batch([
      database.insert(projects).select(
        database.select({
          id: sql<string>`${projectId}`.as('id'),
          slug: sql<string>`${draft.slug}`.as('slug'),
          name: sql<string>`${draft.name}`.as('name'),
          websiteUrl: sql<string>`${draft.websiteUrl}`.as('website_url'),
          normalizedUrl: sql<string>`${draft.normalizedUrl}`.as('normalized_url'),
          tagline: sql<string | null>`${draft.tagline}`.as('tagline'),
          description: sql<string | null>`${draft.description}`.as('description'),
          logoUrl: sql<string | null>`${draft.logoUrl}`.as('logo_url'),
          previewImageUrl: sql<string | null>`${draft.previewImageUrl}`.as('preview_image_url'),
          category: sql<string>`${draft.category}`.as('category'),
          kind: sql<string | null>`${draft.kind}`.as('kind'),
          stage: sql<string>`${draft.stage}`.as('stage'),
          isOpenSource: sql<number>`${draft.isOpenSource ? 1 : 0}`.as('is_open_source'),
          publishedAt: sql<number>`${seconds}`.as('published_at'),
          createdAt: sql<number>`${seconds}`.as('created_at'),
          updatedAt: sql<number>`${seconds}`.as('updated_at'),
        }).from(submissions).where(and(
          eq(submissions.id, input.submissionId),
          eq(submissions.status, 'pending'),
        )).limit(1),
      ),
      database
        .update(submissions)
        .set({
          status: 'approved',
          projectId,
          reviewedBy: input.reviewerId,
          reviewedAt: input.now,
        })
        .where(and(
          eq(submissions.id, input.submissionId),
          eq(submissions.status, 'pending'),
          sql`exists (select 1 from ${projects} where ${projects.id} = ${projectId})`,
        )),
    ])
  }
  catch (error) {
    throw directoryErrorFromDatabase(error, 'INVALID_PROJECT')
  }

  const saved = await database
    .select({ id: projects.id, publishedAt: projects.publishedAt })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1)
  const linked = await database
    .select({ status: submissions.status, projectId: submissions.projectId })
    .from(submissions)
    .where(eq(submissions.id, input.submissionId))
    .limit(1)
  if (!saved[0]?.publishedAt || linked[0]?.status !== 'approved' || linked[0].projectId !== projectId) {
    throw new DirectoryError('NOT_PENDING')
  }

  return {
    submissionId: input.submissionId,
    projectId,
    status: 'approved' as const,
  }
}

export async function rejectSubmission(
  database: Database,
  input: { submissionId: string, reviewerId: string, now: Date },
) {
  if (input.reviewerId.length < 1 || input.reviewerId.length > 200) {
    throw new DirectoryError('INTERNAL_ERROR')
  }

  const existing = await database
    .select({ id: submissions.id })
    .from(submissions)
    .where(eq(submissions.id, input.submissionId))
    .limit(1)
  if (!existing[0]) throw new DirectoryError('NOT_FOUND')

  const updated = await database
    .update(submissions)
    .set({
      status: 'rejected',
      reviewedBy: input.reviewerId,
      reviewedAt: input.now,
    })
    .where(and(eq(submissions.id, input.submissionId), eq(submissions.status, 'pending')))
    .returning({ id: submissions.id })

  if (!updated[0]) throw new DirectoryError('NOT_PENDING')
  return { submissionId: input.submissionId, status: 'rejected' as const }
}
