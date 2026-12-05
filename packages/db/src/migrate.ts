import type { SqliteDriver } from './driver.ts'
import { migrations } from './migrations.generated.ts'

const MIGRATION_TABLE = '__jualinaja_migrations'

function statements(sql: string): string[] {
  return sql
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
}

/** Jalankan migrasi yang belum tercatat. Aman dipanggil berkali-kali. */
export async function migrate(driver: SqliteDriver): Promise<{ applied: string[] }> {
  await driver.run(
    `CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (id TEXT PRIMARY KEY NOT NULL, applied_at INTEGER NOT NULL)`,
  )

  const rows = await driver.all<{ id: string }>(`SELECT id FROM ${MIGRATION_TABLE}`)
  const applied = new Set(rows.map((row) => row.id))
  const justApplied: string[] = []

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue

    await driver.transaction(async (tx) => {
      for (const statement of statements(migration.sql)) {
        await tx.run(statement)
      }
      await tx.run(`INSERT INTO ${MIGRATION_TABLE} (id, applied_at) VALUES (?, ?)`, [
        migration.id,
        Date.now(),
      ])
    })

    justApplied.push(migration.id)
  }

  return { applied: justApplied }
}
