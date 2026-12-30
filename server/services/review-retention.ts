import { and, eq, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../database/client'
import { agentJobs, builderSubmissions, claimRequests, projectBuilders, submissions, webReceipts } from '../database/schema'
import { replayReceipt } from './agent/replay'

const limit = 64
const cutoff = sql`unixepoch() - ${30 * 86400}`

// Resolve holds at write time. A removal of a byline concerns both sides of
// that credit, even if the associated personal profile has never been public.
const holds = sql`with open_targets(kind, target) as (
  select target_type, target_id from web_receipts
    where kind in ('removal', 'update') and decision='pending'
  union select 'project', project_id from claim_requests where status in ('pending','needs_info')
  union select 'builder', builder_id from claim_requests where status in ('pending','needs_info')
  union select 'builder', builder_id from builder_privacy_reviews where reviewed is null
), held(kind, target) as (
  select kind, target from open_targets where target is not null
  union select 'project', project_id from project_builders where credit_id in
    (select target from open_targets where kind='credit')
  union select 'builder', builder_id from project_builders where credit_id in
    (select target from open_targets where kind='credit')
  union select 'credit', credit_id from project_builders where credit_id is not null and (
    project_id in (select target from open_targets where kind='project')
    or builder_id in (select target from open_targets where kind='builder'))
)`

function clearToPurge(project: SQL, builder: SQL) {
  return sql`not exists (select 1 from held where
    (kind='project' and target=${project}) or (kind='builder' and target=${builder}))`
}

const projectDue = sql`s.status in ('approved','rejected') and s.reviewed_at between 1 and ${cutoff}
  and ${clearToPurge(sql`s.project_id`, sql`s.suggested_builder_id`)}`
const builderDue = sql`b.status in ('approved','rejected') and b.reviewed_at between 1 and ${cutoff}
  and ${clearToPurge(sql`coalesce(b.project_id, (select project_id from submissions where id=b.project_submission_id))`, sql`b.builder_id`)}`

// A withdrawal is stored as a rejection with a display flag. Keep only that
// flag so the receipt never changes from "withdrawn" to "rejected".
const withdrawn = '{"withdrawn":true}'
const followUp = sql`case when json_valid(follow_up) then
  case when json_extract(follow_up,'$.withdrawn')=1 then ${withdrawn} end end`
const privateReview = sql`evidence is not null or review_note is not null or
  (follow_up is not null and follow_up <> ${withdrawn})`

export async function purgeClosedReviews(db: Database) {
  // Each subquery skips clean rows. An interrupted run can safely restart.
  // Missing historical closure times must not fall back to submission dates.
  await db.batch([
    db.update(submissions).set({ evidence: null, sourceUrl: null, reviewNote: null, followUp })
      .where(sql`id in (${holds} select s.id from submissions s where
        (source_url is not null or ${privateReview}) and ${projectDue} limit ${limit})`),
    db.update(builderSubmissions).set({ evidence: null, sourceUrl: '', reviewNote: null, followUp })
      .where(sql`id in (${holds} select b.id from builder_submissions b where
        (source_url <> '' or ${privateReview}) and ${builderDue} limit ${limit})`),
    db.update(webReceipts).set({ contact: null, feedback: null, reason: null, sourceUrl: null })
      .where(sql`id in (${holds} select r.id from web_receipts r
        where (r.contact is not null or r.feedback is not null or r.reason is not null or r.source_url is not null)
          and (
            (r.kind in ('project','credit') and exists (select 1 from submissions s where s.id=r.id and ${projectDue}))
            or (r.kind='builder' and exists (select 1 from builder_submissions b where b.id=r.id and ${builderDue}))
            or (r.kind in ('removal','update') and r.decision in ('approved','rejected','withdrawn')
              and r.decided_at between 1 and ${cutoff}
              and not exists (select 1 from held where kind=r.target_type and target=r.target_id))
          ) limit ${limit})`),
    // The approved row is also a grant. Do not change consent, verification,
    // revision, ownership or any field that controls public visibility.
    db.update(claimRequests).set({ evidence: null, sourceUrl: null, feedback: null, note: null })
      .where(sql`id in (${holds} select c.id from claim_requests c
        where (c.evidence is not null or c.source_url is not null or c.feedback is not null or c.note is not null)
          and ((c.status in ('approved','rejected') and c.reviewed between 1 and ${cutoff})
            or (c.status='revoked' and c.revoked between 1 and ${cutoff}))
          and ${clearToPurge(sql`c.project_id`, sql`c.builder_id`)} limit ${limit})`),
    db.update(projectBuilders).set({ evidence: null })
      .where(sql`(project_id, builder_id) in (${holds} select p.project_id, p.builder_id from project_builders p
        where p.evidence is not null and p.verified_at between 1 and ${cutoff}
          and ${clearToPurge(sql`p.project_id`, sql`p.builder_id`)} limit ${limit})`),
  ])
  await compactOldJobs(db)
}

// Old deliveries kept a full second copy of the request. Never compact a
// leased job or replace a payload that changed while its digest was computed.
async function compactOldJobs(db: Database) {
  const due = sql`state='succeeded' and operation in ('project','builder')
    and case when json_valid(payload) then json_type(payload,'$.requestDigest') is null and payload <> '{}' end
    and exists (${holds} select 1 from submissions s where s.id=agent_jobs.id and ${projectDue}
      union all select 1 from builder_submissions b where b.id in (agent_jobs.id,agent_jobs.builder_result_id) and ${builderDue})`
  const jobs = await db.select({ id: agentJobs.id, payload: agentJobs.payload }).from(agentJobs).where(due).limit(16)
  const receipts = await Promise.all(jobs.map(async ({ id, payload }) => {
    const projectId = JSON.parse(payload)?.projectId
    const receipt = await replayReceipt(payload, typeof projectId === 'string' ? projectId : undefined)
    return { id, payload, receipt }
  }))
  const updates = receipts.map(({ id, payload, receipt }) => db.update(agentJobs).set({ payload: receipt })
    .where(and(eq(agentJobs.id, id), eq(agentJobs.payload, payload), due)))
  if (updates.length) await db.batch([updates[0]!, ...updates.slice(1)])
}
