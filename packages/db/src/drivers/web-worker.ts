import initSqlite from '@sqlite.org/sqlite-wasm'
import * as Comlink from 'comlink'
import type { SqlValue } from '../driver.ts'

export interface SqliteWorkerApi {
  all(sql: string, params: SqlValue[]): Promise<Record<string, unknown>[]>
  run(sql: string, params: SqlValue[]): Promise<{ changes: number }>
  close(): Promise<void>
}

const sqlite3 = await initSqlite()

const filename = '/jualinaja.sqlite3'
let database: InstanceType<typeof sqlite3.oo1.DB>

try {
  if (typeof sqlite3.oo1.OpfsDb !== 'function') {
    throw new Error('OPFS VFS is not available')
  }
  database = new sqlite3.oo1.OpfsDb(filename)
} catch (error) {
  console.warn('[sqlite] OPFS unavailable, falling back to in-memory database', error)
  database = new sqlite3.oo1.DB(':memory:', 'c')
}

database.exec('PRAGMA foreign_keys = ON')

const api: SqliteWorkerApi = {
  async all(sql, params) {
    return database.exec({
      sql,
      bind: params,
      rowMode: 'object',
      returnValue: 'resultRows',
    }) as Record<string, unknown>[]
  },

  async run(sql, params) {
    database.exec({ sql, bind: params })
    return { changes: database.changes() }
  },

  async close() {
    database.close()
  },
}

Comlink.expose(api)

self.postMessage({ __jualinajaSqliteReady: true })
