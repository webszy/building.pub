import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { count, eq } from 'drizzle-orm'
import * as schema from '../database/schema/index.ts'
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

function createDatabase(): Database {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE projects (
      id text PRIMARY KEY NOT NULL,
      slug text NOT NULL,
      name text NOT NULL,
      website_url text NOT NULL,
      normalized_url text NOT NULL,
      tagline text,
      description text,
      logo_url text,
      preview_image_url text,
      category text NOT NULL,
      kind text,
      stage text NOT NULL,
      is_open_source integer NOT NULL DEFAULT 0,
      published_at integer,
      created_at integer NOT NULL,
      updated_at integer NOT NULL
    );
    CREATE UNIQUE INDEX projects_slug_unique ON projects (slug);
    CREATE UNIQUE INDEX projects_normalized_url_unique ON projects (normalized_url);
    CREATE TABLE submissions (
      id text PRIMARY KEY NOT NULL,
      url text NOT NULL,
      normalized_url text NOT NULL,
      status text NOT NULL,
      project_id text REFERENCES projects(id),
      reviewed_by text,
      review_note text,
      submitted_at integer NOT NULL,
      reviewed_at integer
    );
    CREATE UNIQUE INDEX submissions_pending_normalized_url_unique ON submissions (normalized_url) WHERE status = 'pending';
    CREATE TABLE submission_rate_limits (
      bucket_key text PRIMARY KEY NOT NULL,
      window_started_at integer NOT NULL,
      attempt_count integer NOT NULL
    );
    CREATE TABLE builders (
      id text PRIMARY KEY NOT NULL,
      slug text NOT NULL,
      name text NOT NULL,
      avatar_url text,
      created_at integer NOT NULL
    );
    CREATE TABLE project_builders (
      project_id text NOT NULL,
      builder_id text NOT NULL,
      PRIMARY KEY (project_id, builder_id)
    );
  `)

  const run = (sql: string, params: Array<string | number | bigint | null | Uint8Array>, method: 'run' | 'all' | 'values' | 'get') => {
    const statement = sqlite.prepare(sql)
    const bound = params.map(value => value)
    if (method === 'run') {
      statement.run(...bound)
      return { rows: [] }
    }
    const rows = statement.all(...bound).map(row => Object.values(row as Record<string, unknown>))
    if (method === 'get') return { rows: rows[0] ?? [] }
    return { rows }
  }

  return drizzle(async (sql, params, method) => run(sql, params, method), async (batch) => {
    sqlite.exec('BEGIN IMMEDIATE')
    try {
      const results = batch.map(query => run(query.sql, query.params, query.method))
      sqlite.exec('COMMIT')
      return results
    }
    catch (error) {
      try {
        sqlite.exec('ROLLBACK')
      }
      catch {
        // RAISE(ABORT) already ends the transaction.
      }
      throw error
    }
  }, { schema }) as unknown as Database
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
