import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'
import type { SqliteDriver, SqlValue } from '@jualinaja/db'

/**
 * Driver SQLite native untuk shell Capacitor (Android/iOS). Plugin menyimpan
 * database di direktori aplikasi, jadi data tetap ada setelah app ditutup.
 */
export async function createCapacitorDriver(): Promise<SqliteDriver> {
  const connection = new SQLiteConnection(CapacitorSQLite)
  const consistent = await connection.checkConnectionsConsistency()
  const existing = consistent.result
    ? await connection.isConnection('jualinaja', false)
    : { result: false }
  const database = existing.result
    ? await connection.retrieveConnection('jualinaja', false)
    : await connection.createConnection('jualinaja', false, 'no-encryption', 1, false)
  if (!(await database.isDBOpen()).result) await database.open()
  let depth = 0

  const driver: SqliteDriver = {
    async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
      const result = await database.query(sql, [...params])
      return (result.values ?? []) as T[]
    },

    async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
      const result = await database.run(sql, [...params], false)
      return { changes: result.changes?.changes ?? 0 }
    },

    async transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T> {
      const savepoint = `sp_${depth}`
      const outermost = depth === 0
      depth += 1
      if (outermost) {
        await database.beginTransaction()
      } else {
        await database.execute(`SAVEPOINT ${savepoint}`, false)
      }
      try {
        const result = await fn(driver)
        if (outermost) {
          await database.commitTransaction()
        } else {
          await database.execute(`RELEASE ${savepoint}`, false)
        }
        return result
      } catch (error) {
        if (outermost) {
          await database.rollbackTransaction()
        } else {
          await database.execute(`ROLLBACK TO ${savepoint}`, false)
        }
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
