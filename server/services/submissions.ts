import { and, asc, count, desc, eq, exists, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../database/client'
import { activeAccount, reviewableSubmission } from './account-lifecycle'
import { prepareBuilderSubmission } from './builder-submissions'
import { reviewText } from './builder-profile'
import { publicAttribution, publishedProject } from './projects'
import { builders, builderSubmissions, projectBuilders, projects, submissionRateLimits, submissions, webReceipts } from '../database/schema'
import {
  normalizeProjectUrl,
  ProjectUrlError,
  submissionStatuses,
  type SubmissionStatus,
} from '../../shared/projects'
import {
  parseProjectDraft,
  parseSubmissionBody,
  PROJECT_HOURLY_LIMIT,
  SUBMISSION_GLOBAL_LIMIT,
  SUBMISSION_GLOBAL_WINDOW_SECONDS,
  SUBMISSION_IP_LIMIT,
  SUBMISSION_IP_WINDOW_SECONDS,
  SUBMISSION_URL_MAX,
  type ProjectDraft,
  type AdminSubmissionListData,
  type AdminSubmission,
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

function toAdminSubmission(row: typeof submissions.$inferSelect): AdminSubmission {
  return {
    id: row.id,
    followUp: row.followUp,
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
    kind: row.kind,
    revision: row.revision,
    sourceUrl: row.sourceUrl,
    builderReceiptId: row.builderReceiptId,
    evidence: row.evidence,
    suggestedBuilderId: row.suggestedBuilderId,
    reviewNote: row.reviewNote,
    submittedBy: row.submittedBy,
  }
}

export async function consumeIpWindow(database: Database, bucketKey: string, now: Date, limit = SUBMISSION_IP_LIMIT, windowSeconds = SUBMISSION_IP_WINDOW_SECONDS, guard?: SQL) {
  const nowSeconds = Math.floor(now.getTime() / 1000)
  const cutoff = nowSeconds - windowSeconds
  const rows = await database
    .insert(submissionRateLimits)
    .values({
      bucketKey: guard ? sql`case when ${guard} then ${bucketKey} end` : bucketKey,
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

  if (Number(rows[0]?.attemptCount ?? 0) > limit) {
    throw new DirectoryError('RATE_LIMITED')
  }
}

// Put these counters in the same D1 batch as the accepted row. A full window
// trips the existing count >= 0 CHECK, rolling back all writes including counters.
export function submissionWindows(db: Database, bucket: string, now: Date, project: boolean,
  limits = { writes: SUBMISSION_IP_LIMIT, hourly: PROJECT_HOURLY_LIMIT }) {
  const seconds = Math.floor(now.getTime() / 1000)
  const reserve = (key: string, limit: number, window: number) => {
    const reset = sql`${submissionRateLimits.windowStartedAt} <= ${seconds - window}`
    const used = submissionRateLimits.attemptCount
    return db.insert(submissionRateLimits).values({ bucketKey: key, windowStartedAt: seconds, attemptCount: 1 })
      .onConflictDoUpdate({ target: submissionRateLimits.bucketKey, set: {
        attemptCount: sql`case when ${reset} then 1 when ${used} >= ${limit} then -1 else ${used}+1 end`,
        windowStartedAt: sql`case when ${reset} then ${seconds} else ${submissionRateLimits.windowStartedAt} end`,
      } })
  }
  return [
    reserve('write:' + bucket, limits.writes, SUBMISSION_IP_WINDOW_SECONDS),
    ...(project ? [reserve('project:' + bucket, limits.hourly, 3600)] : []),
    reserve('submission:global', SUBMISSION_GLOBAL_LIMIT, SUBMISSION_GLOBAL_WINDOW_SECONDS),
    // Discard expired request buckets without tying a visitor identifier to any job.
    db.delete(submissionRateLimits).where(sql`bucket_key in (select bucket_key from submission_rate_limits
      where window_started_at <= ${seconds - 3600}
        and (bucket_key like 'write:%' or bucket_key like 'project:%' or bucket_key like 'v1:%' or bucket_key like 'web:%'
          or bucket_key like 'claim:%' or bucket_key like 'notice:%' or (bucket_key like 'mail:%' and window_started_at <= ${seconds - 86400}))
      limit 64)`),
  ]
}

export async function assertAvailableProjectUrl(database: Database, normalizedUrl: string) {
  const existingProject = await database
    .select({ publishedAt: projects.publishedAt })
    .from(projects)
    .where(eq(projects.normalizedUrl, normalizedUrl))
    .limit(1)
  if (existingProject[0]?.publishedAt) throw new DirectoryError('ALREADY_PUBLISHED')
  if (existingProject[0]) throw new DirectoryError('URL_TAKEN')

  // Keep alternate platform URLs that an editor has already resolved reserved.
  const previous = await database
    .select({ status: submissions.status })
    .from(submissions)
    .where(and(eq(submissions.normalizedUrl, normalizedUrl), sql`${submissions.status} in ('pending', 'approved')`))
    .limit(1)
  if (previous[0]) throw new DirectoryError(previous[0].status === 'approved' ? 'URL_TAKEN' : 'ALREADY_PENDING')
}

// Nested submission objects must not smuggle server-owned fields past a
// parser that deliberately projects a legacy flat body onto editable fields.
const projectKeys = new Set([
  'projectUrl', 'name', 'tagline', 'description', 'logoUrl', 'previewImageUrl', 'category', 'stage', 'kind',
  // Older clients also send these transport fields. They grant no privileges.
  'batchId', 'sourceUrl', 'confirmed', 'idempotencyKey',
])

export function editableProject(input: Record<string, unknown>) {
  return Object.entries(input).every(([key, value]) => projectKeys.has(key)
    && (value == null || typeof value === 'string' || (key === 'confirmed' && typeof value === 'boolean')))
}

export function publicProfile(input: unknown) {
  const keys = ['slug', 'name', 'type', 'headline', 'bio', 'avatarUrl', 'websiteUrl', 'githubUrl', 'xUrl', 'linkedinUrl', 'sourceUrl']
  return !!input && typeof input === 'object' && !Array.isArray(input)
    && Object.entries(input).every(([key, value]) => keys.includes(key) && (value == null || typeof value === 'string'))
}

interface SubmissionInput {
  projectUrl: string
  project?: SubmissionProjectDetails
  author?: unknown
  submittedBy?: string
  now: Date
}

export async function prepareSubmission(database: Database, input: SubmissionInput, id: string) {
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

  if (input.project && !parseSubmissionBody({ ...input.project, projectUrl: input.projectUrl }).ok) {
    throw new DirectoryError('INVALID_PROJECT')
  }
  await assertAvailableProjectUrl(database, normalizedUrl)

  let suggestedBuilderId: string | null = null
  let evidence: string | null = null
  let paired
  if (input.author != null) {
    if (typeof input.author !== 'object') throw new DirectoryError('INVALID_BODY')
    const author = input.author as Record<string, unknown>
    if (Object.keys(author).some(k => !['builderId', 'profile', 'sourceUrl', 'evidence', 'evidenceUrl'].includes(k))
      || (author.profile !== undefined && !publicProfile(author.profile))) throw new DirectoryError('INVALID_BODY')
    if (typeof author.builderId === 'string' && !author.profile) {
      const match = await database.select({ id: builders.id }).from(builders)
        .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
        .innerJoin(projects, eq(projectBuilders.projectId, projects.id))
        .where(and(eq(builders.id, author.builderId), publicAttribution)).get()
      if (!match) throw new DirectoryError('INVALID_BODY')
      suggestedBuilderId = match.id
      evidence = reviewText(author.evidence, true)
    } else if (author.builderId === undefined && author.profile) {
      paired = await prepareBuilderSubmission(database, author, input.now, input.submittedBy ?? null, id)
    } else {
      throw new DirectoryError('INVALID_BODY')
    }
  }
  const project = {
    ...input.project, submittedBy: input.submittedBy, suggestedBuilderId, evidence, id,
    url: input.projectUrl, normalizedUrl, status: 'pending' as const, submittedAt: input.now,
  }
  return { project, paired }
}

// A signed-in receipt has no code_hash, so an invalid owner trips the
// web_authority CHECK and rolls back the entire mixed submission batch.
export function insertReceipts(db: Database, rows: (typeof webReceipts.$inferInsert)[]) {
  return db.insert(webReceipts).values(rows.map(row => row.owner ? {
    ...row, owner: sql`case when ${activeAccount(db, row.owner)} then ${row.owner} end`,
  } : row))
}

export async function createSubmission(
  database: Database,
  input: SubmissionInput & { bucketKey: string, track?: (id: string, builderId?: string) => (typeof webReceipts.$inferInsert)[] },
): Promise<SubmissionReceipt> {
  const id = crypto.randomUUID()
  const { project, paired } = await prepareSubmission(database, input, id)
  try {
    const institutional = !!input.submittedBy && !input.track
    const authorized = input.submittedBy && !input.track ? activeAccount(database, input.submittedBy, true) : sql`1`
    await database.batch([
      database.insert(submissions).values({
        ...project, institutional,
        id: sql`case when ${authorized} and not exists (select 1 from agent_jobs where entity = ${'project:' + project.normalizedUrl}
          and state in ('queued','unsent')) then ${id} end`,
      }),
      ...(paired ? [database.insert(builderSubmissions).values({ ...paired, institutional })] : []),
      ...(input.track ? [insertReceipts(database, input.track(id, paired?.id))] : []),
      ...submissionWindows(database, input.bucketKey, input.now, true),
    ])
  }
  catch (error) {
    const mapped = directoryErrorFromDatabase(error, 'INVALID_URL')
    if (mapped.code !== 'INTERNAL_ERROR') throw mapped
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
): Promise<AdminSubmissionListData> {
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
    submissions: rows.map(toAdminSubmission),
    page: query.page,
    pageSize: query.pageSize,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / query.pageSize),
    counts,
  }
}

export async function getSubmission(database: Database, id: string): Promise<AdminSubmission> {
  const rows = await database.select().from(submissions).where(eq(submissions.id, id)).limit(1)
  const row = rows[0]
  if (!row) throw new DirectoryError('NOT_FOUND')
  return toAdminSubmission(row)
}

// Canonical URLs and all historical approved aliases form one identity
// space. Evaluate this inside the deciding statement, even after a precheck.
function ownsOrFree(url: string, projectId: string) {
  return sql`not exists (select 1 from projects p where p.normalized_url = ${url} and p.id <> ${projectId})
    and not exists (select 1 from submissions s where s.normalized_url = ${url}
      and s.status = 'approved' and s.project_id is not ${projectId})`
}

export async function approveSubmission(
  database: Database,
  input: { submissionId: string, reviewerId: string, revision?: unknown, draft?: ProjectDraft, existingProjectId?: unknown, reviewNote?: unknown, feedback?: unknown, now: Date },
) {
  if (input.reviewerId.length < 1 || input.reviewerId.length > 200) {
    throw new DirectoryError('INTERNAL_ERROR')
  }

  const revision = input.revision ?? 0
  if (typeof revision !== 'number') throw new DirectoryError('INVALID_BODY')
  const currentRows = await database
    .select({ id: submissions.id, status: submissions.status, revision: submissions.revision, followUp: submissions.followUp,
      projectId: submissions.projectId, normalizedUrl: submissions.normalizedUrl })
    .from(submissions)
    .where(eq(submissions.id, input.submissionId))
    .limit(1)
  const current = currentRows[0]
  if (!current) throw new DirectoryError('NOT_FOUND')
  if (current.status !== 'pending') throw new DirectoryError('NOT_PENDING')

  if (current.followUp?.feedback && !current.followUp.reply) throw new DirectoryError('NOT_PENDING')
  if (current.revision !== revision) throw new DirectoryError('STALE_REVISION')
  if (current.projectId && current.projectId !== input.existingProjectId) throw new DirectoryError('INVALID_BODY')
  const reviewNote = reviewText(input.reviewNote)
  const feedback = reviewText(input.feedback)
  const followUp = feedback ? { ...current.followUp, feedback } : undefined
  const pending = and(reviewableSubmission(submissions), eq(submissions.id, current.id), eq(submissions.status, 'pending'), eq(submissions.revision, revision),
    eq(submissions.normalizedUrl, current.normalizedUrl), activeAccount(database, input.reviewerId, true))
  if (input.existingProjectId != null) {
    const projectId = input.existingProjectId
    if (typeof projectId !== 'string') throw new DirectoryError('INVALID_BODY')
    const eligible = database.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), publishedProject))
    const [saved] = await database.update(submissions).set({
      status: 'approved', projectId, reviewNote, followUp, reviewedBy: input.reviewerId, reviewedAt: input.now,
    }).where(and(pending, exists(eligible), ownsOrFree(current.normalizedUrl, projectId))).returning()
    if (!saved) {
      if (!await eligible.get()) throw new DirectoryError('NO_PUBLIC_PROJECT')
      if (await database.select({ id: submissions.id }).from(submissions).where(pending).get()) throw new DirectoryError('URL_TAKEN')
      throw new DirectoryError('STALE_REVISION')
    }
    return { submissionId: input.submissionId, projectId, status: 'approved' as const }
  }
  const parsed = parseProjectDraft(input.draft)
  if (!parsed.ok) throw new DirectoryError(parsed.code)
  const draft = parsed.draft
  const slugOwner = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.slug, draft.slug))
    .limit(1)
  if (slugOwner[0]) throw new DirectoryError('SLUG_TAKEN')

  const urlOwner = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.normalizedUrl, draft.normalizedUrl))
    .limit(1)
  if (urlOwner[0]) throw new DirectoryError('URL_TAKEN')
  const alias = await database.select({ id: submissions.id }).from(submissions)
    .where(and(eq(submissions.normalizedUrl, draft.normalizedUrl), eq(submissions.status, 'approved'))).get()
  if (alias) throw new DirectoryError('URL_TAKEN')

  const projectId = crypto.randomUUID()
  const seconds = Math.floor(input.now.getTime() / 1000)
  const urls = and(ownsOrFree(current.normalizedUrl, projectId), ownsOrFree(draft.normalizedUrl, projectId))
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
          firstPublishedAt: sql`null`.as('first_published_at'),
          createdAt: sql<number>`${seconds}`.as('created_at'),
          updatedAt: sql<number>`${seconds}`.as('updated_at'),
        }).from(submissions).where(and(pending, urls)).limit(1),
      ),
      database
        .update(submissions)
        .set({
          status: 'approved',
          reviewNote,
          followUp,
          projectId,
          reviewedBy: input.reviewerId,
          reviewedAt: input.now,
        })
        .where(and(
          pending, sql`exists (select 1 from ${projects} where ${projects.id} = ${projectId})`,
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
    if (await database.select({ id: submissions.id }).from(submissions).where(and(pending, sql`not (${urls})`)).get()) {
      throw new DirectoryError('URL_TAKEN')
    }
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
  input: { submissionId: string, reviewerId: string, revision?: unknown, reviewNote?: unknown, feedback?: unknown, now: Date },
) {
  if (input.reviewerId.length < 1 || input.reviewerId.length > 200) {
    throw new DirectoryError('INTERNAL_ERROR')
  }

  const revision = input.revision ?? 0
  if (typeof revision !== 'number') throw new DirectoryError('INVALID_BODY')
  const existing = await database
    .select({ id: submissions.id, followUp: submissions.followUp })
    .from(submissions)
    .where(eq(submissions.id, input.submissionId))
    .limit(1)
  if (!existing[0]) throw new DirectoryError('NOT_FOUND')

  const feedback = reviewText(input.feedback)
  const updated = await database
    .update(submissions)
    .set({
      status: 'rejected',
      followUp: feedback ? { ...existing[0].followUp, feedback } : undefined,
      reviewNote: reviewText(input.reviewNote),
      reviewedBy: input.reviewerId,
      reviewedAt: input.now,
    })
    .where(and(eq(submissions.id, input.submissionId), eq(submissions.status, 'pending'), eq(submissions.revision, revision), activeAccount(database, input.reviewerId, true)))
    .returning({ id: submissions.id })

  if (!updated[0]) throw new DirectoryError('NOT_PENDING')
  return { submissionId: input.submissionId, status: 'rejected' as const }
}
