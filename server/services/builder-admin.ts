import { and, eq, exists, isNull, sql } from 'drizzle-orm'
import type { BuilderProfile as Profile } from '../../shared/builders'
import { profileFields, reviewText } from './builder-profile'
import { runDatabaseOperation } from '../database/client'
import { activeAccount } from './account-lifecycle'
import { agentJobs, builders, projectBuilders, projects } from '../database/schema'
import { DirectoryError, directoryErrorFromDatabase } from '../utils/directory-error'
import { requireAdmin } from '../utils/require-admin'
import { getBuilderById } from './builders'
import { getProjectById, publishedProject, verifiedAttribution } from './projects'

type ServerEvent = Parameters<typeof requireAdmin>[0]
export async function createBuilder(event: ServerEvent, input: Profile) {
  const admin = await requireAdmin(event)
  const fields = profileFields(input)
  const { slug, name } = fields
  if (!slug || !name) throw new DirectoryError('INVALID_BODY')
  return runDatabaseOperation(event, async (db) => {
    const now = new Date()
    const [row] = await db.insert(builders).values({
      ...fields, slug, name, createdAt: now, updatedAt: now,
      id: sql`case when ${activeAccount(db, admin.id, true)} then ${crypto.randomUUID()} end`,
    }).onConflictDoNothing({ target: builders.slug }).returning()
    if (!row) throw new DirectoryError('SLUG_TAKEN')
    return row
  })
}

export async function updateBuilder(event: ServerEvent, id: string, input: Partial<Profile>) {
  const admin = await requireAdmin(event)
  const fields = profileFields(input)
  if (!Object.keys(fields).length) throw new DirectoryError('INVALID_BODY')
  return runDatabaseOperation(event, async (db) => {
    try {
      const [row] = await db.update(builders).set({ ...fields, updatedAt: new Date() }).where(and(eq(builders.id, id), activeAccount(db, admin.id, true))).returning()
      if (!row) throw new DirectoryError('NOT_FOUND')
      return row
    } catch (error) {
      throw directoryErrorFromDatabase(error, 'INVALID_BODY')
    }
  })
}

// Explicit admin approval of a reviewed public profile. Never inferred from a link.
export async function setBuilderPublished(event: ServerEvent, id: string, publish: boolean) {
  const admin = await requireAdmin(event)
  if (typeof publish !== 'boolean') throw new DirectoryError('INVALID_BODY')
  return runDatabaseOperation(event, async (db) => {
    const eligible = db.select({ id: projects.id }).from(projectBuilders)
      .innerJoin(projects, eq(projects.id, projectBuilders.projectId))
      .where(and(eq(projectBuilders.builderId, id), verifiedAttribution, publishedProject))
    const [row] = await db.update(builders).set({
      publishedAt: publish ? sql`coalesce(${builders.publishedAt}, unixepoch())` : null,
      updatedAt: new Date(),
    }).where(and(eq(builders.id, id), activeAccount(db, admin.id, true), publish ? exists(eligible) : undefined)).returning()
    if (!row) throw new DirectoryError(await getBuilderById(db, id) ? 'NO_PUBLIC_PROJECT' : 'NOT_FOUND')
    return row
  })
}

// Confirm exactly this pair. A different verified author is a conflict, never replaced implicitly.
export async function verifyProjectBuilder(event: ServerEvent, projectId: string, builderId: string, options?: { evidence: unknown, publish: boolean }) {
  const admin = await requireAdmin(event)
  const evidence = reviewText(options?.evidence, !!options)
  return runDatabaseOperation(event, async (db) => {
    const project = await getProjectById(db, projectId)
    if (!project || !await getBuilderById(db, builderId)) throw new DirectoryError('NOT_FOUND')
    if (options?.publish && (!project.publishedAt || project.publishedAt.getTime() > Date.now())) throw new DirectoryError('NO_PUBLIC_PROJECT')
    try {
      const verifiedAt = new Date()
      const audit = { verifiedAt, verifiedBy: admin.id, evidence }
      // A stale reviewer or withdrawn work yields NULL, aborting all writes in this batch.
      const eligible = db.select({ id: projects.id }).from(projects).where(and(
        eq(projects.id, projectId), activeAccount(db, admin.id, true), options?.publish ? publishedProject : undefined,
      ))
      const verify = db.insert(projectBuilders).values({
        projectId: sql`(${eligible})`, builderId, ...audit,
      }).onConflictDoUpdate({
        target: [projectBuilders.projectId, projectBuilders.builderId],
        set: audit,
        setWhere: isNull(projectBuilders.verifiedAt),
      })
      const release = db.update(agentJobs).set({
        credit: null,
        entity: sql`case when entity = ${'credit:' + projectId} then null else entity end`,
      }).where(sql`credit = ${'work:' + projectId} or credit in
        (select 'request:' || id from submissions where project_id = ${projectId})`)
      if (options?.publish === true) {
        await db.batch([verify, db.update(builders).set({
          publishedAt: sql`case when ${builders.publishedAt} is null and exists (
            select 1 from publication_changes where kind='builder' and target=${builderId}
            and operation='withdraw' and status='approved') then null
            else coalesce(${builders.publishedAt}, unixepoch()) end`,
        }).where(eq(builders.id, builderId)), release])
      } else {
        await db.batch([verify, release])
      }
    } catch (error) {
      throw directoryErrorFromDatabase(error, 'INVALID_BODY')
    }
  })
}

export async function unlinkProjectBuilder(event: ServerEvent, projectId: string, builderId: string) {
  const admin = await requireAdmin(event)
  return runDatabaseOperation(event, async (db) => {
    const [deleted] = await db.delete(projectBuilders).where(and(
      eq(projectBuilders.projectId, projectId), eq(projectBuilders.builderId, builderId), activeAccount(db, admin.id, true),
    )).returning({ id: projectBuilders.projectId })
    // Repeated unlink remains idempotent for an authorized administrator.
    if (!deleted && !await db.select({ id: projects.id }).from(projects)
      .where(and(eq(projects.id, projectId), activeAccount(db, admin.id, true))).get()) throw new DirectoryError('FORBIDDEN')
  })
}
