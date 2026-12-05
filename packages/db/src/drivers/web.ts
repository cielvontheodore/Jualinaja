import * as Comlink from 'comlink'
import type { SqliteDriver, SqlValue } from '../driver.ts'
import type { SqliteWorkerApi } from './web-worker.ts'

const LOCK_NAME = 'jualinaja-db'
const READY_FLAG = '__jualinajaSqliteReady'

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request(LOCK_NAME, fn) : fn()
}

/**
 * Driver web: SQLite WASM + OPFS berjalan di dedicated worker.
 * Web Locks mencegah dua tab menulis bersamaan.
 *
 * Worker memuat WASM lebih lama daripada panggilan pertama, jadi kita tunggu
 * sinyal siap sebelum mengirim perintah; Comlink tidak mengantre pesan awal.
 */
export function createWebDriver(name = 'jualinaja-db'): SqliteDriver {
  const worker = new Worker(new URL('./web-worker.ts', import.meta.url), {
    type: 'module',
    name,
  })
  const remote = Comlink.wrap<SqliteWorkerApi>(worker)

  const ready = new Promise<void>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.data && event.data[READY_FLAG] === true) {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
        resolve()
      }
    }
    const onError = (event: ErrorEvent) => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      reject(new Error(event.message || 'SQLite worker failed to start'))
    }
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
  })

  const driver: SqliteDriver = {
    async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
      await ready
      return remote.all(sql, [...params]) as Promise<T[]>
    },

    async run(sql: string, params: readonly SqlValue[] = []): Promise<{ changes: number }> {
      await ready
      return remote.run(sql, [...params])
    },

    async transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T> {
      await ready
      return withLock(async () => {
        await remote.run('BEGIN IMMEDIATE', [])
        try {
          const result = await fn(driver)
          await remote.run('COMMIT', [])
          return result
        } catch (error) {
          await remote.run('ROLLBACK', []).catch(() => undefined)
          throw error
        }
      })
    },

    async close(): Promise<void> {
      await ready.catch(() => undefined)
      await remote.close()
      worker.terminate()
    },
  }

  return driver
}
