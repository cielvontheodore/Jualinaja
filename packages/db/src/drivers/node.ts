import { DatabaseSync } from 'node:sqlite'
import type { SqliteDriver, SqlValue } from '../driver.ts'

/** Driver Node untuk test, seed, dan tooling. Memakai `node:sqlite` bawaan. */
export function createNodeDriver(path = ':memory:'): SqliteDriver {
  const database = new DatabaseSync(path)
  database.exec('PRAGMA foreign_keys = ON')
  if (path !== ':memory:') database.exec('PRAGMA journal_mode = WAL')

  let depth = 0

  const driver: SqliteDriver = {
    async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
      return database.prepare(sql).all(...params) as T[]
    },

    async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
      const result = database.prepare(sql).run(...params)
      return { changes: Number(result.changes) }
    },

    async transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T> {
      const savepoint = `sp_${depth}`
      const outermost = depth === 0
      depth += 1

      database.exec(outermost ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`)
      try {
        const result = await fn(driver)
        database.exec(outermost ? 'COMMIT' : `RELEASE ${savepoint}`)
        return result
      } catch (error) {
        if (outermost) database.exec('ROLLBACK')
        else database.exec(`ROLLBACK TO ${savepoint}`)
        throw error
      } finally {
        depth -= 1
      }
    },

    async close(): Promise<void> {
      database.close()
    },
  }

  return driver
}
