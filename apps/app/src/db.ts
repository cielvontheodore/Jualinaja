import { type Database, openDatabase } from '@jualinaja/db'
import { createWebDriver } from '@jualinaja/db/web'

let databasePromise: Promise<Database> | null = null

/**
 * Database lokal bersama antar tab. Migrasi dan seed dijalankan sekali saat
 * pertama dibuka; Web Locks mencegah dua tab menulis bersamaan.
 */
export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = openDatabase(createWebDriver(), { seed: true }).catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}
