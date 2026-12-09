import { type Database, openDatabase, type SqliteDriver } from '@jualinaja/db'
import { createWebDriver } from '@jualinaja/db/web'

let databasePromise: Promise<Database> | null = null

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

function isCapacitorNative(): boolean {
  const capacitor = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return capacitor?.isNativePlatform?.() ?? false
}

/**
 * Pilih driver sesuai shell: SQLite native di Tauri/Capacitor, OPFS di web.
 * Import plugin native dilakukan dinamis agar bundel web tidak memuatnya.
 */
async function createDriver(): Promise<SqliteDriver> {
  if (isTauri()) {
    const { createTauriDriver } = await import('./lib/db-tauri')
    return createTauriDriver()
  }
  if (isCapacitorNative()) {
    const { createCapacitorDriver } = await import('./lib/db-capacitor')
    return createCapacitorDriver()
  }
  return createWebDriver()
}

/**
 * Database lokal bersama antar tab. Migrasi dan seed dijalankan sekali saat
 * pertama dibuka; Web Locks mencegah dua tab menulis bersamaan.
 */
export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = createDriver()
      .then((driver) => openDatabase(driver, { seed: true }))
      .catch((error: unknown) => {
        databasePromise = null
        throw error
      })
  }
  return databasePromise
}
