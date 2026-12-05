import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy'
import type { SqliteDriver, SqlValue } from './driver.ts'
import * as schema from './schema.ts'

export type Orm = SqliteRemoteDatabase<typeof schema>

/**
 * Adapter Drizzle sqlite-proxy di atas SqliteDriver.
 * Drizzle memetakan hasil select berdasarkan urutan kolom, jadi objek diubah ke array.
 */
export function createOrm(driver: SqliteDriver): Orm {
  return drizzle(
    async (query, params, method) => {
      if (method === 'run') {
        await driver.run(query, params as SqlValue[])
        return { rows: [] }
      }

      const rows = await driver.all<Record<string, unknown>>(query, params as SqlValue[])
      return { rows: rows.map((row) => Object.values(row)) }
    },
    { schema },
  )
}
