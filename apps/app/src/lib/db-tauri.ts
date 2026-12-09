import type { SqliteDriver, SqlValue } from '@jualinaja/db'
import Database from '@tauri-apps/plugin-sql'

/** Driver SQLite native untuk shell Tauri. */
export async function createTauriDriver(): Promise<SqliteDriver> {
  const database = await Database.load('sqlite:jualinaja.db')
  let depth = 0

  const driver: SqliteDriver = {
    async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
      return database.select<T[]>(sql, [...params])
    },

    async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
      const result = await database.execute(sql, [...params])
      return { changes: result.rowsAffected }
    },

    async transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T> {
      const savepoint = `sp_${depth}`
      const outermost = depth === 0
      depth += 1
      await database.execute(outermost ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`)
      try {
        const result = await fn(driver)
        await database.execute(outermost ? 'COMMIT' : `RELEASE ${savepoint}`)
        return result
      } catch (error) {
        await database.execute(outermost ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}`)
        throw error
      } finally {
        depth -= 1
      }
    },

    async close(): Promise<void> {
      await database.close()
    },
  }

  return driver
}
