import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { isProjectSlug } from '../../shared/submissions'
import type { Database } from '../database/client'
import {
  agentJobs as jobs, builderSubmissions as profiles, builders, projectBuilders, projects,
  publicationChanges as changes, submissions,
} from '../database/schema'
import { publicAttribution, publicCredit, publishedProject } from './projects'

type Result = 'missing' | 'waiting' | 'closed' | { path: string, target: string, name: string }

async function builderResult(db: Database, id: string, credit: string | null): Promise<Result> {
  const request = await db.select({
    status: profiles.status, builderId: profiles.builderId, published: builders.publishedAt,
    projectId: sql<string | null>`coalesce(${profiles.projectId}, ${submissions.projectId})`,
  }).from(profiles).leftJoin(builders, eq(builders.id, profiles.builderId))
    .leftJoin(submissions, and(eq(submissions.id, profiles.projectSubmissionId), eq(submissions.status, 'approved')))
    .where(eq(profiles.id, id)).get()
  if (request?.status === 'pending') return 'waiting'
  if (request?.status !== 'approved' || !request.builderId) return 'closed'
  if (request.projectId && !await db.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.id, request.projectId), publishedProject)).get()) return 'closed'
  if (request.published) {
    // A proposal for an existing work cannot be satisfied by a different credit.
    const target = await db.select({ slug: builders.slug, name: builders.name }).from(builders)
      .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
      .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
      .where(and(eq(builders.id, request.builderId), publicAttribution,
        request.projectId ? eq(projects.id, request.projectId) : undefined)).get()
    if (target && isProjectSlug(target.slug)) return { path: '/builder/' + target.slug, name: target.name, target: 'builder:' + request.builderId }
    return request.projectId && credit ? 'waiting' : 'closed'
  }
  // A named work is no longer available to this unpublished profile after
  // its reservation was released. A general first-work proposal can still wait.
  if (request.projectId && !credit) return 'closed'
  // A new profile starts unpublished until an editor verifies a public work.
  const withdrawn = await db.select({ id: changes.id }).from(changes).where(and(
    eq(changes.kind, 'builder'), eq(changes.target, request.builderId),
    eq(changes.operation, 'withdraw'), eq(changes.status, 'approved'),
  )).get()
  return withdrawn ? 'closed' : 'waiting'
}

export async function getSubmissionResult(db: Database, id: string) {
  const result = await resolveSubmissionResult(db, id)
  return typeof result === 'object' ? { path: result.path } : result
}

export async function resolveSubmissionResult(db: Database, id: string): Promise<Result> {
  // A joint intake shares a queue job but each application has its own public result.
  const job = await db.select({
    id: jobs.id, operation: jobs.operation, state: jobs.state, credit: jobs.credit,
    existingProject: sql<string | null>`case when ${jobs.state} = 'succeeded' and ${jobs.operation} = 'project'
      then json_extract(${jobs.payload}, '$.projectId') end`,
  }).from(jobs).where(and(
    isNull(jobs.owner), isNull(jobs.tokenId), or(eq(jobs.id, id), eq(jobs.builderResultId, id)),
  )).get()
  if (!job || job.operation === 'supplement') return 'missing'
  if (job.state === 'failed') return 'closed'
  if (job.state !== 'succeeded') return 'waiting'
  if (job.operation === 'builder' || job.id !== id) return builderResult(db, id, job.credit)

  const request = await db.select({
    status: submissions.status, projectId: projects.id, name: projects.name, slug: projects.slug, credited: builders.id,
  }).from(submissions)
    .leftJoin(projects, and(eq(projects.id, submissions.projectId), publishedProject))
    .leftJoin(projectBuilders, and(eq(projectBuilders.projectId, projects.id), eq(projectBuilders.builderId, submissions.suggestedBuilderId)))
    .leftJoin(builders, and(eq(builders.id, projectBuilders.builderId), or(publicAttribution, publicCredit)))
    .where(eq(submissions.id, id)).get()
  if (request?.status === 'pending') return 'waiting'
  if (request?.status !== 'approved' || !request.projectId || !request.name || !request.slug || !isProjectSlug(request.slug)) return 'closed'
  // A credit on an existing project needs the exact proposed pair. Verification
  // releases the reservation, so a later unlink must not look like a new review.
  if (job.existingProject) {
    if (request.projectId !== job.existingProject) return 'closed'
    if (!request.credited) return job.credit ? 'waiting' : 'closed'
  }
  return { path: '/product/' + request.slug, name: request.name, target: 'project:' + request.projectId }
}
