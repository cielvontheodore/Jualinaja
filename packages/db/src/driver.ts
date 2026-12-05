export type SqlValue = string | number | null | Uint8Array

/**
 * Kontrak minimum semua platform. Drizzle sqlite-proxy berjalan di atas `all`/`run`;
 * migrasi dan operasi khusus memakai kontrak yang sama.
 */
export interface SqliteDriver {
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqlValue[]): Promise<T[]>
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>
  transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T>
  close(): Promise<void>
}
