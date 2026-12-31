import { and, desc, eq, exists, sql } from 'drizzle-orm'
import { identityLinks, type BuilderProfile } from '../../shared/builders'
import type { SubmissionStatus } from '../../shared/projects'
import { parseHttpUrl } from '../../shared/submissions'
import type { Database } from '../database/client'
import { activeAccount, reviewableSubmission } from './account-lifecycle'
import { builders, builderSubmissions as requests, projects, projectBuilders, submissions, publicationChanges } from '../database/schema'
import { DirectoryError, directoryErrorFromDatabase } from '../utils/directory-error'
import { requiredProfile, reviewText } from './builder-profile'
import { getBuilderById } from './builders'
import { authorizedProfile, publishedProject, verifiedAttribution } from './projects'

const identities = {
  id: builders.id, name: builders.name, slug: builders.slug, websiteUrl: builders.websiteUrl,
  githubUrl: builders.githubUrl, linkedinUrl: builders.linkedinUrl, xUrl: builders.xUrl,
}

export async function findBuilderDuplicates(db: Database, profile: BuilderProfile, includePending = true) {
  const links = identityLinks(profile)
  const matches = (candidate: BuilderProfile) => candidate.slug === profile.slug
    || identityLinks(candidate).some(link => links.includes(link))
  const existing = await db.select(identities).from(builders)
  const pending = includePending
    ? await db.select({ profile: requests.profile }).from(requests).where(eq(requests.status, 'pending'))
    : []
  return { total: existing.length, existing: existing.filter(matches), pending: pending.some(row => matches(row.profile)) }
}

export async function prepareBuilderSubmission(
  db: Database, input: unknown, now: Date, submittedBy: string | null, projectSubmissionId?: string,
) {
  if (!input || typeof input !== 'object') throw new DirectoryError('INVALID_BODY')
  const { profile: raw, sourceUrl, projectId, evidence } = input as Record<string, unknown>
  const profile = requiredProfile(raw)
  if (typeof sourceUrl !== 'string' || !parseHttpUrl(sourceUrl)) throw new DirectoryError('INVALID_BODY')
  if (projectId != null) {
    if (projectSubmissionId || typeof projectId !== 'string') throw new DirectoryError('INVALID_BODY')
    const project = await db.select({ id: projects.id }).from(projects)
      .where(and(eq(projects.id, projectId), publishedProject)).get()
    if (!project) throw new DirectoryError('NO_PUBLIC_PROJECT')
  }
  const duplicates = await findBuilderDuplicates(db, profile)
  if (duplicates.existing.length || duplicates.pending) throw new DirectoryError('BUILDER_CONFLICT')
  return {
    id: crypto.randomUUID(), profile, slug: profile.slug, sourceUrl: sourceUrl.trim(),
    projectId: projectId ?? null, projectSubmissionId, evidence: reviewText(evidence, !!(projectId || projectSubmissionId)),
    status: 'pending' as const, submittedBy, submittedAt: now,
  }
}

export async function createBuilderSubmission(db: Database, input: unknown, submittedBy: string, now = new Date()) {
  const values = await prepareBuilderSubmission(db, input, now, submittedBy)
  try {
    await db.insert(requests).values({
      ...values, institutional: true, id: sql`case when ${activeAccount(db, submittedBy, true)} then ${values.id} end`,
    })
    return { id: values.id, status: values.status }
  } catch (error) {
    throw directoryErrorFromDatabase(error, 'INVALID_BODY')
  }
}

export async function getBuilderSubmission(db: Database, id: string) {
  const row = await db.select().from(requests).where(eq(requests.id, id)).get()
  if (!row) throw new DirectoryError('NOT_FOUND')
  return row
}

export async function listBuilderSubmissions(db: Database, query: { status: SubmissionStatus, page: number, pageSize: number }) {
  const rows = await db.select({ request: requests, pairedProjectId: submissions.projectId, projectUrl: submissions.url })
    .from(requests).leftJoin(submissions, eq(requests.projectSubmissionId, submissions.id))
    .where(eq(requests.status, query.status)).orderBy(desc(requests.submittedAt), requests.id)
    .limit(query.pageSize + 1).offset((query.page - 1) * query.pageSize)
  return {
    items: rows.slice(0, query.pageSize).map(({ request, pairedProjectId, projectUrl }) => ({
      ...request, projectId: request.projectId ?? pairedProjectId, projectUrl,
    })),
    hasMore: rows.length > query.pageSize,
  }
}

export async function reviewBuilderSubmission(
  db: Database, id: string, reviewerId: string, input: Record<string, unknown>, now = new Date(),
) {
  const request = await getBuilderSubmission(db, id)
  if (request.status !== 'pending') throw new DirectoryError('NOT_PENDING')
  if ((input.revision ?? 0) !== request.revision) throw new DirectoryError('STALE_REVISION')
  const pending = and(reviewableSubmission(requests), activeAccount(db, reviewerId, true), eq(requests.id, id), eq(requests.status, 'pending'), eq(requests.revision, request.revision))
  const feedback = reviewText(input.feedback)
  const audit = {
    reviewedBy: reviewerId, reviewedAt: now, reviewNote: reviewText(input.reviewNote),
    followUp: feedback ? { ...request.followUp, feedback } : undefined,
  }
  if (input.action === 'reject') {
    const [saved] = await db.update(requests).set({ status: 'rejected', ...audit }).where(pending).returning()
    if (!saved) throw new DirectoryError('NOT_PENDING')
    return saved
  }
  if (request.followUp?.feedback && !request.followUp.reply) throw new DirectoryError('NOT_PENDING')
  if (input.action !== 'approve') throw new DirectoryError('INVALID_BODY')
  const existingId = input.existingBuilderId
  if (existingId != null && (typeof existingId !== 'string' || !await getBuilderById(db, existingId))) {
    throw new DirectoryError('NOT_FOUND')
  }
  const builderId = existingId ?? crypto.randomUUID()
  const target = db.select({ id: builders.id }).from(builders).where(eq(builders.id, builderId))
  const approve = db.update(requests).set({ status: 'approved', builderId, ...audit })
    .where(and(pending, exists(target))).returning()
  if (existingId) {
    const [saved] = await approve
    if (!saved) throw new DirectoryError('NOT_PENDING')
    return saved
  }

  const profile = requiredProfile(input.profile ?? request.profile)
  const matches = await findBuilderDuplicates(db, profile, false)
  if (matches.existing.length) throw new DirectoryError('BUILDER_CONFLICT')
  // If another approval inserted a profile since link matching, require a fresh check.
  const unchanged = identityLinks(profile).length
    ? sql`(select count(*) from ${builders}) = ${matches.total}`
    : undefined
  const seconds = Math.floor(now.getTime() / 1000)
  // Gate both writes on the same pending row. Replays cannot leave a second profile.
  try {
    const insert = db.insert(builders).select(db.select({
      id: sql<string>`${builderId}`.as('id'),
      slug: sql<string>`${profile.slug}`.as('slug'),
      name: sql<string>`${profile.name}`.as('name'),
      avatarUrl: sql`${profile.avatarUrl ?? null}`.as('avatar_url'),
      type: sql`${profile.type}`.as('type'),
      headline: sql`${profile.headline ?? null}`.as('headline'),
      bio: sql`${profile.bio ?? null}`.as('bio'),
      websiteUrl: sql`${profile.websiteUrl ?? null}`.as('website_url'),
      githubUrl: sql`${profile.githubUrl ?? null}`.as('github_url'),
      xUrl: sql`${profile.xUrl ?? null}`.as('x_url'),
      linkedinUrl: sql`${profile.linkedinUrl ?? null}`.as('linkedin_url'),
      updatedAt: sql`${seconds}`.as('updated_at'),
      publishedAt: sql`null`.as('published_at'),
      firstPublishedAt: sql`null`.as('first_published_at'),
      createdAt: sql`${seconds}`.as('created_at'),
    }).from(requests).where(and(pending, unchanged)))
    const [, [saved]] = await db.batch([insert, approve])
    if (!saved) {
      const latest = await getBuilderSubmission(db, id)
      throw new DirectoryError(latest.status === 'pending' ? 'BUILDER_CONFLICT' : 'NOT_PENDING')
    }
    return saved
  } catch (error) {
    throw directoryErrorFromDatabase(error, 'INVALID_BODY')
  }
}

// Private selector data. Includes reviewed profiles still waiting for a first credit.
// The same pair may be proposed in a project receipt and a separate builder submission.
export const pendingCreditSuggestions = sql`
  with candidates as (
    select id as submissionId, project_id as projectId, suggested_builder_id as builderId, evidence, url as source
    from submissions where status='approved' and suggested_builder_id is not null
    union all
    select b.id, coalesce(b.project_id, s.project_id), b.builder_id, coalesce(b.evidence, s.evidence), coalesce(s.url, b.source_url)
    from builder_submissions b left join submissions s
      on s.status='approved' and (s.id=b.project_submission_id or s.builder_receipt_id=b.id)
    where b.status='approved'
  )
  select submissionId, projectId, builderId, evidence, source from (
    select candidates.*, row_number() over (partition by projectId, builderId order by submissionId) as position
    from candidates join projects on projects.id=projectId
    where ${publishedProject} and not exists (
      select 1 from project_builders where project_id=projectId and ${verifiedAttribution}
    )
  ) where position=1`

export async function reviewResources(db: Database) {
  const [profiles, works, credits, suggestions, paired, changes] = await Promise.all([
    db.select({ ...identities, type: builders.type,
      publicationAllowed: sql<number>`case when ${authorizedProfile} then 1 else 0 end`, headline: builders.headline, bio: builders.bio, publishedAt: builders.publishedAt }).from(builders).orderBy(builders.name),
    db.select({ id: projects.id, name: projects.name, slug: projects.slug, websiteUrl: projects.websiteUrl,
      tagline: projects.tagline, description: projects.description, normalizedUrl: projects.normalizedUrl, publishedAt: projects.publishedAt }).from(projects).orderBy(projects.name),
    db.select().from(projectBuilders).where(verifiedAttribution),
    db.all<{ submissionId: string, projectId: string, builderId: string, evidence: string | null, source: string }>(pendingCreditSuggestions),
    db.select({ submissionId: requests.projectSubmissionId, name: sql<string>`json_extract(${requests.profile}, '$.name')`,
      status: requests.status, evidence: requests.evidence, source: requests.sourceUrl }).from(requests)
      .innerJoin(submissions, eq(submissions.id, requests.projectSubmissionId)).where(eq(submissions.status, 'pending')),
    db.select().from(publicationChanges).where(eq(publicationChanges.status, 'pending')),
  ])
  return { changes, profiles, works, credits, suggestions, paired }
}
