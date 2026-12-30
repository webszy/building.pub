import assert from 'node:assert/strict'
import { test } from 'node:test'
import { count, eq } from 'drizzle-orm'
import type { Database } from '../database/client.ts'
import { projects, submissions } from '../database/schema/index.ts'
import { listPublishedProjects } from './projects.ts'
import {
  approveSubmission,
  createSubmission,
  rejectSubmission,
} from './submissions.ts'
import { DirectoryError } from '../utils/directory-error.ts'
import { parseProjectDraft, SUBMISSION_IP_LIMIT } from '../../shared/submissions.ts'
import { createTestDatabase } from '../../scripts/test-database.ts'

function createDatabase(): Database {
  const { database, sqlite } = createTestDatabase()
  sqlite.exec("insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at) values ('admin-local','editor','admin',1,1,1)")
  return database
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise
  }
  catch (error) {
    assert.ok(error instanceof DirectoryError)
    return error.code
  }
  assert.fail('expected DirectoryError')
}

const draftInput = {
  name: 'North Star',
  slug: 'north-star',
  websiteUrl: 'https://north.example/app',
  category: 'AI & Agents',
  stage: 'Launched',
  isOpenSource: true,
}

test('anonymous submit stores one pending row and blocks duplicates', async () => {
  const database = createDatabase()
  const now = new Date('2026-11-07T00:00:00Z')
  const created = await createSubmission(database, {
    projectUrl: 'https://north.example/app/',
    bucketKey: 'visitor-a',
    now,
  })
  assert.equal(created.status, 'pending')

  const rows = await database.select().from(submissions)
  assert.equal(rows.length, 1)
  assert.equal(rows[0]?.status, 'pending')
  assert.equal(rows[0]?.projectId, null)
  assert.equal(rows[0]?.reviewedAt, null)
  assert.equal(rows[0]?.normalizedUrl, 'https://north.example/app')

  assert.equal(await codeOf(createSubmission(database, {
    projectUrl: 'https://north.example/app?utm_source=x',
    bucketKey: 'visitor-a',
    now,
  })), 'ALREADY_PENDING')
  assert.equal(await codeOf(createSubmission(database, {
    projectUrl: 'not a url',
    bucketKey: 'visitor-a',
    now,
  })), 'INVALID_URL')
})

test('rejected links can be submitted again and published links cannot', async () => {
  const database = createDatabase()
  const now = new Date('2026-11-07T00:00:00Z')
  const created = await createSubmission(database, {
    projectUrl: 'https://rejected.example',
    bucketKey: 'visitor-b',
    now,
  })
  await rejectSubmission(database, {
    submissionId: created.id,
    reviewerId: 'admin-local',
    now,
  })
  const again = await createSubmission(database, {
    projectUrl: 'https://rejected.example/',
    bucketKey: 'visitor-b',
    now,
  })
  assert.notEqual(again.id, created.id)
  assert.equal(again.status, 'pending')

  const parsed = parseProjectDraft(draftInput)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  const approved = await approveSubmission(database, {
    submissionId: again.id,
    reviewerId: 'admin-local',
    draft: parsed.draft,
    now,
  })
  assert.equal(approved.status, 'approved')
  assert.equal(await codeOf(createSubmission(database, {
    projectUrl: 'https://north.example/app',
    bucketKey: 'visitor-c',
    now,
  })), 'ALREADY_PUBLISHED')
  assert.equal(await codeOf(approveSubmission(database, {
    submissionId: again.id,
    reviewerId: 'admin-local',
    draft: parsed.draft,
    now,
  })), 'NOT_PENDING')

  const projectRows = await database.select({ total: count() }).from(projects)
  assert.equal(Number(projectRows[0]?.total ?? 0), 1)
  const linked = await database.select().from(submissions).where(eq(submissions.id, again.id))
  assert.equal(linked[0]?.projectId, approved.projectId)
  assert.equal(linked[0]?.reviewedBy, 'admin-local')

  const published = await listPublishedProjects(database, { page: 1, pageSize: 12, sort: 'published' })
  assert.equal(published.total, 1)
  assert.equal(published.projects[0]?.slug, 'north-star')
  assert.equal(published.catalog.projects, 1)
  assert.equal(published.projects.some(project => project.websiteUrl.includes('rejected.example')), false)
})

test('slug conflicts and repeat approval do not create extra projects', async () => {
  const database = createDatabase()
  const now = new Date('2026-11-07T00:00:00Z')
  const first = await createSubmission(database, {
    projectUrl: 'https://one.example',
    bucketKey: 'visitor-d',
    now,
  })
  const second = await createSubmission(database, {
    projectUrl: 'https://two.example',
    bucketKey: 'visitor-d',
    now,
  })
  const parsed = parseProjectDraft(draftInput)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  await approveSubmission(database, {
    submissionId: first.id,
    reviewerId: 'admin-local',
    draft: { ...parsed.draft, websiteUrl: 'https://one.example', normalizedUrl: 'https://one.example' },
    now,
  })
  const conflict = parseProjectDraft({
    ...draftInput,
    websiteUrl: 'https://two.example',
  })
  assert.equal(conflict.ok, true)
  if (!conflict.ok) return
  assert.equal(await codeOf(approveSubmission(database, {
    submissionId: second.id,
    reviewerId: 'admin-local',
    draft: conflict.draft,
    now,
  })), 'SLUG_TAKEN')
  const stillPending = await database.select().from(submissions).where(eq(submissions.id, second.id))
  assert.equal(stillPending[0]?.status, 'pending')
  assert.equal(stillPending[0]?.projectId, null)
  const projectRows = await database.select({ total: count() }).from(projects)
  assert.equal(Number(projectRows[0]?.total ?? 0), 1)
})

test('submission bursts are limited per visitor bucket', async () => {
  const database = createDatabase()
  const now = new Date('2026-11-07T00:00:00Z')
  for (let index = 0; index < SUBMISSION_IP_LIMIT; index += 1) {
    await createSubmission(database, {
      projectUrl: `https://burst.example/${index}`,
      bucketKey: 'visitor-e',
      now,
    })
  }
  assert.equal(await codeOf(createSubmission(database, {
    projectUrl: 'https://burst.example/over',
    bucketKey: 'visitor-e',
    now,
  })), 'RATE_LIMITED')
  const rows = await database.select({ total: count() }).from(submissions)
  assert.equal(Number(rows[0]?.total ?? 0), SUBMISSION_IP_LIMIT)
})
