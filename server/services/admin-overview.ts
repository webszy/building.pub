import { sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { pendingCreditSuggestions } from './builder-submissions'
import { pendingIdentity } from './claims'
import { personalProfile, publicAttribution, publishedProject, verifiedAttribution } from './projects'

interface Overview {
  projects: number
  builders: number
  newProjects: number
  newBuilders: number
  pageViews: number
  projectReviews: number
  builderReviews: number
  credits: number
  claims: number
  identities: number
  requests: number
  changes: number
}

export async function adminOverview(db: Database, now = Math.floor(Date.now() / 1000)) {
  // A calendar day in UTC+8. Keep all queues and public counts in one snapshot.
  const offset = 8 * 3600
  const start = Math.floor((now + offset) / 86400) * 86400 - offset
  const totals = await db.get<Overview>(sql`
    with catalog as (
      select first_published_at from projects where ${publishedProject}
    ), profiles as (
      select distinct builders.id, builders.first_published_at from builders
      join project_builders on project_builders.builder_id=builders.id
      join projects on projects.id=project_builders.project_id where ${publicAttribution}
    )
    select
      (select count(*) from catalog) as projects,
      (select count(*) from profiles) as builders,
      (select count(*) from catalog where first_published_at between ${start} and ${now}) as newProjects,
      (select count(*) from profiles where first_published_at between ${start} and ${now}) as newBuilders,
      (select count(*) from discovery_events where occurred between ${start} and ${now}
        and kind in ('project_view', 'builder_view', 'page_view')) as pageViews,
      (select count(*) from submissions where status='pending') as projectReviews,
      (select count(*) from builder_submissions where status='pending') as builderReviews,
      (select count(*) from (${pendingCreditSuggestions})) +
        (select count(*) from project_builders
          join projects on projects.id=project_builders.project_id
          join builders on builders.id=project_builders.builder_id
          where ${publishedProject} and ${verifiedAttribution} and ${personalProfile} and public_source is null) as credits,
      (select count(*) from claim_requests where status='pending') as claims,
      (select count(*) from claim_requests join builders on builders.id=claim_requests.builder_id
        where ${pendingIdentity}) as identities,
      (select count(*) from web_receipts where decision='pending') +
        (select count(*) from builder_privacy_reviews where reviewed is null) as requests,
      (select count(*) from publication_changes where status='pending') as changes
  `)
  return { ...totals, asOf: new Date(now * 1000).toISOString() }
}
