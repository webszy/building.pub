import { and, eq, exists, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import { normalizeProjectUrl } from '../../../shared/projects'
import { identityLinks } from '../../../shared/builders'
import { parseSubmissionBody, PROJECT_HOURLY_LIMIT, SUBMISSION_IP_LIMIT } from '../../../shared/submissions'
import { invalidFields, type Fields } from '../../../shared/agent-contract'
import type { Database } from '../../database/client'
import {
  agentJobs as jobs, builderSubmissions as requests, submissionNotifications as notices, submissions, projectBuilders, projects, builders,
} from '../../database/schema'
import { DirectoryError, directoryErrorFromDatabase } from '../../utils/directory-error'
import { requiredProfile } from '../builder-profile'
import { prepareBuilderSubmission } from '../builder-submissions'
import { prepareSubmission, submissionWindows } from '../submissions'
import { prepareCredit } from '../web-submissions'
import { publicAttribution } from '../projects'
import { listPublishedBuilders } from '../builders'
import { mailReady } from '../submission-email'
import { exactProject } from './catalog'
import { digest, IntakeError, seconds } from './access'
import { replayReceipt } from './replay'

type Job = typeof jobs.$inferSelect
type Operation = 'project' | 'builder'
export interface IntakeQueue { send(body: { v: 2, id: string }): Promise<unknown> }
export function limits(env: Record<string, unknown>) {
  function limit(key: string, fallback: number) {
    const n = Number(env['INTAKE_' + key])
    return Number.isSafeInteger(n) && n > 0 ? n : fallback
  }
  return { reads: limit('READS', 60), writes: limit('WRITES', SUBMISSION_IP_LIMIT), hourly: limit('HOURLY', PROJECT_HOURLY_LIMIT),
    batch: Math.min(10, limit('BATCH', 10)), capacity: limit('CAPACITY', 200) }
}

const active = inArray(jobs.state, ['unsent', 'queued'])
const anonymous = and(isNull(jobs.owner), isNull(jobs.tokenId))
const pending = (id: string) => and(eq(jobs.id, id), anonymous, active)
const conflict = () => new IntakeError(409, 'DUPLICATE_OR_CONFLICT')

function validate(operation: Operation, data: Fields, stored = false) {
  // The attestation is required at admission, not copied into the queue.
  // Retain the canonical request format for jobs already accepted and their retries.
  const fields = invalidFields(operation === 'project' ? 'submit_project' : 'submit_builder', data)
    .filter(key => !(stored && key === 'adultTermsAccepted' && !Object.hasOwn(data, key)))
  if (fields.length) throw new IntakeError(400, 'INVALID_FIELDS', undefined, fields)
}

async function existingPath(db: Database, operation: Operation, data: Fields) {
  if (data.projectId) return
  if (operation === 'project') {
    const existing = await exactProject(db, data.projectUrl!)
    if (!existing) return
    if (data.builderId || data.builder) throw new IntakeError(409, 'USE_PUBLIC_PROJECT_ID')
    return '/product/' + existing.slug
  }
  const links = identityLinks(requiredProfile(data))
  const matches = (await listPublishedBuilders(db)).builders.filter(b =>
    b.slug === data.slug || identityLinks(b).some(link => links.includes(link)))
  if (matches.length > 1) throw conflict()
  if (matches[0] && !identityLinks(matches[0]).some(link => links.includes(link))) {
    throw new IntakeError(409, 'BUILDER_SLUG_CONFLICT_REVIEW_REQUIRED')
  }
  if (matches[0]) return '/builder/' + matches[0].slug
}

async function prepare(db: Database, id: string, operation: Operation, data: Fields) {
  const now = new Date()
  const evidence = data.evidenceUrl ? data.evidenceUrl + '\n' + data.evidence : ''
  const profile = operation === 'builder' ? data : data.builder
  const author = profile ? { profile, sourceUrl: profile.sourceUrl!, evidence }
    : data.builderId ? { builderId: data.builderId, evidence } : undefined
  const guards: SQL[] = []
  if (data.builderId) {
    guards.push(exists(db.select({ id: builders.id }).from(builders)
      .innerJoin(projectBuilders, eq(projectBuilders.builderId, builders.id))
      .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
      .where(and(eq(builders.id, data.builderId), publicAttribution))))
  }
  if (data.projectId) {
    const prepared = await prepareCredit(db, data.projectId, author!, now, null, id)
    guards.push(prepared.guard)
    return { ...prepared, guards, entity: prepared.builder ? 'builder:' + prepared.builder.slug : 'credit:' + data.projectId,
      credit: 'work:' + data.projectId }
  }
  if (operation === 'builder') {
    const builder = await prepareBuilderSubmission(db, author, now, null)
    return { builder, project: undefined, guards, entity: 'builder:' + builder.slug, credit: null }
  }
  const parsed = parseSubmissionBody(data)
  if (!parsed.ok || !parsed.project) throw new DirectoryError('INVALID_PROJECT')
  const { project, paired } = await prepareSubmission(db, { ...parsed, author, now }, id)
  guards.push(sql`not exists (select 1 from projects where normalized_url=${project.normalizedUrl})
    and not exists (select 1 from submissions where normalized_url=${project.normalizedUrl} and status in ('pending','approved'))`)
  return { project, builder: paired, guards, entity: 'project:' + project.normalizedUrl, credit: author ? 'request:' + id : null }
}

async function dispatch(db: Database, queue: IntakeQueue | undefined, job: Job) {
  if (job.state !== 'unsent') return
  if (!queue) throw new IntakeError(503, 'QUEUE_UNAVAILABLE_REPLAY_KEY', 30)
  const now = seconds()
  // Acquire the send lease before I/O. A lost acknowledgement can be retried after one minute.
  const [leased] = await db.update(jobs).set({ sent: now }).where(and(pending(job.id), eq(jobs.state, 'unsent'),
    sql`(${jobs.sent} is null or ${jobs.sent} <= ${now - 60})`)).returning({ id: jobs.id })
  // A sender in flight cannot promise success, but another delivery may have completed.
  const checkHandoff = async () => {
    const current = await db.select({ state: jobs.state }).from(jobs).where(eq(jobs.id, job.id)).get()
    if (current?.state === 'succeeded' || current?.state === 'queued') return
    if (current?.state === 'unsent') throw new IntakeError(503, 'SEND_PENDING_REPLAY_KEY', 30)
    throw new IntakeError(409, 'INTAKE_CLOSED')
  }
  if (!leased) return checkHandoff()
  const lease = and(pending(job.id), eq(jobs.state, 'unsent'), eq(jobs.sent, now))
  try {
    await queue.send({ id: job.id, v: 2 })
  } catch {
    await db.update(jobs).set({ sent: null }).where(lease)
    throw new IntakeError(503, 'SEND_FAILED_REPLAY_KEY', 30)
  }
  const ack = await db.update(jobs).set({ state: 'queued' }).where(lease).returning({ id: jobs.id }).get()
  if (!ack) await checkHandoff()
}

export async function accept(db: Database, queue: IntakeQueue | undefined, bucket: string, operation: Operation,
  data: Fields, quota: ReturnType<typeof limits>, base: string, env?: unknown) {
  validate(operation, data)
  // Contact data is private and first-write-only. Never retain it in the
  // replay payload, include it in a queue message or copy it into the draft.
  const { idempotencyKey, projectContactEmail, contactSourceUrl, adultTermsAccepted: _accepted, ...clean } = data
  const key = await digest(idempotencyKey!)
  if (clean.projectUrl) {
    const parsed = parseSubmissionBody(clean)
    if (!parsed.ok) throw new DirectoryError(parsed.code)
    clean.projectUrl = normalizeProjectUrl(parsed.projectUrl)
  }
  const payload = JSON.stringify(clean, [...new Set([...Object.keys(clean), ...Object.keys(clean.builder ?? {})])].sort())
  const lookup = () => db.select().from(jobs).where(and(anonymous, eq(jobs.operation, operation), eq(jobs.key, key))).get()
  const replay = async (job: Job) => {
    if (job.state === 'failed') throw new IntakeError(409, 'INTAKE_CLOSED')
    // Older completed jobs still contain their canonical request until cleanup.
    if (job.payload !== payload && (job.state !== 'succeeded' || job.payload !== await replayReceipt(payload, clean.projectId))) {
      throw new IntakeError(409, 'IDEMPOTENCY_CONFLICT')
    }
    await dispatch(db, queue, job)
    const result = base + '/submission-result/'
    return { status: 'accepted', message: 'Submitted for review.', url: result + job.id,
      ...(job.builderResultId ? { builderUrl: result + job.builderResultId } : {}) }
  }
  const prior = await lookup()
  if (prior) return replay(prior)
  const path = await existingPath(db, operation, clean)
  if (path) return { status: 'already_exists', url: base + path, message: 'Already listed.' }
  if (!queue) throw new IntakeError(503, 'QUEUE_UNAVAILABLE', 30)
  if (projectContactEmail && !mailReady(env)) throw new IntakeError(503, 'NOTIFICATIONS_UNAVAILABLE')
  const id = crypto.randomUUID()
  const now = seconds()
  const batch = clean.batchId ?? null
  const capacity = sql`(select count(*) from agent_jobs where state in ('queued','unsent')
    and (owner is null or error is null or error <> 'HANDOFF_UNCERTAIN')) < ${quota.capacity}`
  const room = sql`(select count(*) from agent_jobs where owner is null and batch_id=${batch} and created > ${now - 3600}) < ${quota.batch}`
  let saved
  try {
    const { entity, credit, builder, guards } = await prepare(db, id, operation, clean)
    await db.update(jobs).set({ entity: null, credit: null }).where(and(
      sql`(${jobs.entity}=${entity} or ${jobs.credit}=${credit})`,
      sql`(${jobs.id} in (select id from submissions where status='rejected')
        or ${jobs.id} in (select id from builder_submissions where status='rejected'))`,
    ))
    const available = builder ? sql`not exists (select 1 from agent_jobs where state in ('queued','unsent')
      and json_valid(payload) and coalesce(json_extract(payload,'$.builder.slug'),json_extract(payload,'$.slug'))=${builder.slug})` : sql`1`
    // A failed admission guard yields a NULL primary key and rolls back the entire batch.
    const insert = db.insert(jobs).values({
      id: sql`case when ${and(capacity, room, available, ...guards)} then ${id} end`, operation, key, payload, entity, credit,
      builderResultId: clean.builder ? builder!.id : null, batchId: batch, state: 'unsent', created: now,
    }).returning()
    const [[row]] = await db.batch([
      insert,
      ...(projectContactEmail ? [db.insert(notices).values({
        id, jobId: id, projectContactEmail, contactSourceUrl, updatedAt: now,
      })] : []),
      ...submissionWindows(db, bucket, new Date(), operation === 'project', quota),
    ])
    saved = row
  } catch (error) {
    const raced = await lookup()
    if (raced) return replay(raced)
    if (error instanceof IntakeError) throw error
    const mapped = directoryErrorFromDatabase(error, 'INVALID_BODY')
    if (mapped.code === 'RATE_LIMITED') throw new IntakeError(429, 'RATE_LIMITED', 60)
    if (mapped.code === 'INVALID_BODY' || mapped.code === 'INVALID_PROJECT' || mapped.code === 'INVALID_URL') throw mapped
    const [stats] = await db.select({ capacity, room }).from(jobs).limit(1)
    if (stats && !stats.capacity) throw new IntakeError(429, 'QUEUE_FULL', 30)
    if (stats && !stats.room) throw new IntakeError(429, 'BATCH_FULL', 3600)
    if (mapped.code === 'INTERNAL_ERROR' && !String((error as Error).cause ?? error).includes('agent_jobs.')) throw error
    throw conflict()
  }
  if (!saved) throw new IntakeError(503, 'QUEUE_UNAVAILABLE', 30)
  return replay(saved)
}

export async function consume(db: Database, id: string) {
  const job = await db.select().from(jobs).where(pending(id)).get()
  if (!job) return
  if (job.operation !== 'project' && job.operation !== 'builder') throw conflict()
  const data: Fields = JSON.parse(job.payload)
  validate(job.operation, { ...data, idempotencyKey: 'queue-validation' }, true)
  const { project, builder, guards, entity, credit } = await prepare(db, id, job.operation, data)
  if (job.entity !== entity || job.credit !== credit || !!data.builder !== !!job.builderResultId) throw conflict()
  const commitId = crypto.randomUUID()
  const guard = and(pending(id), eq(jobs.payload, job.payload), eq(jobs.operation, job.operation), eq(jobs.entity, entity), ...guards)
  const claim = db.update(jobs).set({
    state: 'succeeded', commitId, payload: await replayReceipt(job.payload, data.projectId),
  }).where(guard)
  // The per-delivery nonce prevents writes if another delivery won or a reference changed.
  const committed = db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, id), eq(jobs.commitId, commitId)))
  const guardedId = sql<string>`(${committed})`
  try {
    if (project) {
      const insert = db.insert(submissions).values({ ...project, sourceUrl: data.sourceUrl, id: guardedId })
      if (builder) await db.batch([claim, insert, db.insert(requests).values({ ...builder, id: job.builderResultId! })])
      else await db.batch([claim, insert])
    } else if (builder) {
      await db.batch([claim, db.insert(requests).values({ ...builder, id: guardedId })])
    }
  } catch (error) {
    if (!await db.select().from(jobs).where(pending(id)).get()) return
    if (!await db.select().from(jobs).where(guard).get()) throw conflict()
    throw directoryErrorFromDatabase(error, 'INVALID_BODY')
  }
}

export interface Delivery { body: unknown, attempts: number, ack(): void, retry(options: { delaySeconds: number }): void }
export async function deliver(db: Database, message: Delivery) {
  const body = message.body as { id?: unknown, v?: unknown } | null
  // v1 jobs remain frozen for manual reconciliation. Never reinterpret a historical write as anonymous.
  if (body?.v !== 2 || typeof body.id !== 'string') return message.ack()
  try {
    await consume(db, body.id)
  } catch (error) {
    const permanent = error instanceof IntakeError ? error.status < 500 : error instanceof DirectoryError && error.code !== 'INTERNAL_ERROR'
    if (!permanent && message.attempts < 5) return message.retry({ delaySeconds: Math.min(60, 2 ** message.attempts) })
    const code = error instanceof IntakeError ? error.message : error instanceof DirectoryError ? error.code : 'PROCESSING_FAILED'
    await db.batch([
      db.update(jobs).set({ state: 'failed', error: code, entity: null, credit: null, payload: '{}' }).where(pending(body.id)),
      db.update(notices).set({ state: 'closed', updatedAt: seconds(), email: null, projectContactEmail: null, contactSourceUrl: null })
        .where(and(eq(notices.jobId, body.id), eq(notices.state, 'waiting'),
          exists(db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, body.id), eq(jobs.state, 'failed')))))),
    ])
  }
  message.ack()
}

// An abandoned handoff must not depend on another visitor replaying the key.
// Ignore legacy authenticated jobs and never close a currently leased send.
export async function expireIntake(db: Database) {
  const now = seconds()
  const expired = and(anonymous, active, sql`${jobs.created} <= ${now - 86400}`,
    sql`(${jobs.sent} is null or ${jobs.sent} <= ${now - 60})`)
  const due = db.select({ id: jobs.id }).from(jobs).where(expired).orderBy(jobs.created).limit(32)
  await db.batch([
    db.update(notices).set({ state: 'closed', updatedAt: now, email: null, projectContactEmail: null, contactSourceUrl: null })
      .where(and(eq(notices.state, 'waiting'), inArray(notices.jobId, due))),
    db.update(jobs).set({ state: 'failed', error: 'INTAKE_EXPIRED', payload: '{}', entity: null, credit: null })
      .where(inArray(jobs.id, due)),
  ])
}
