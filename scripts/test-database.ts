import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { drizzle } from 'drizzle-orm/d1'
import * as schema from '../server/database/schema/index.ts'

const migrationDirectory = new URL('../drizzle/', import.meta.url)
export const migrationFiles = readdirSync(migrationDirectory).filter(file => /^\d{4}.*\.sql$/.test(file)).sort()

export function applyTestMigrations(sqlite: DatabaseSync, files = migrationFiles) {
  for (const file of files) sqlite.exec(readFileSync(new URL(file, migrationDirectory), 'utf8'))
}

/** D1-shaped bridge over an isolated, disposable SQLite database; never opens .wrangler state. */
export function createTestDatabase(files = migrationFiles) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  applyTestMigrations(sqlite, files)

  class Statement {
    constructor(readonly sql: string, readonly parameters: Array<string | number | null> = []) {}
    bind(...parameters: Array<string | number | null>) { return new Statement(this.sql, parameters) }
    async raw() {
      const statement = sqlite.prepare(this.sql)
      statement.setReturnArrays(true)
      return statement.all(...this.parameters)
    }
    async all() {
      return { success: true, results: sqlite.prepare(this.sql).all(...this.parameters), meta: {} }
    }
    async run() {
      const result = sqlite.prepare(this.sql).run(...this.parameters)
      return { success: true, results: [], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }
    }
    async first() { return sqlite.prepare(this.sql).get(...this.parameters) ?? null }
  }

  const binding = {
    prepare: (sql: string) => new Statement(sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const results = []
        for (const statement of statements) results.push(await statement.all())
        sqlite.exec('COMMIT')
        return results
      }
      catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  const database = drizzle(binding as unknown as Parameters<typeof drizzle>[0], { schema })
  return { sqlite, database, binding, close: () => sqlite.close() }
}
