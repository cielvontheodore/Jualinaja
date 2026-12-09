import type { Database } from '../database.ts'

const TABLES_IN_ORDER = [
  'businesses',
  'outlets',
  'users',
  'memberships',
  'devices',
  'categories',
  'tax_rates',
  'products',
  'product_variants',
  'shifts',
  'orders',
  'order_items',
  'payments',
  'refunds',
  'refund_items',
  'cash_movements',
  'stock_movements',
  'stock_levels',
  'settings',
  'outbox',
  'sync_state',
  'sync_conflicts',
  'audit_logs',
] as const

export interface BackupFile {
  readonly format: 'jualinaja-backup'
  readonly version: 1
  readonly createdAt: number
  readonly tables: Readonly<Record<string, ReadonlyArray<Record<string, unknown>>>>
}

export async function exportBackup(database: Database, now = Date.now()): Promise<BackupFile> {
  const tables: Record<string, Array<Record<string, unknown>>> = {}
  for (const table of TABLES_IN_ORDER) {
    tables[table] = await database.driver.all<Record<string, unknown>>(`SELECT * FROM ${table}`)
  }
  return { format: 'jualinaja-backup', version: 1, createdAt: now, tables }
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

export async function importBackup(database: Database, value: unknown): Promise<void> {
  if (!value || typeof value !== 'object') throw new Error('File backup tidak valid')
  const backup = value as Partial<BackupFile>
  if (backup.format !== 'jualinaja-backup' || backup.version !== 1 || !backup.tables) {
    throw new Error('Format backup tidak dikenal')
  }

  await database.transaction(async (tx) => {
    for (const table of [...TABLES_IN_ORDER].reverse()) {
      await tx.driver.run(`DELETE FROM ${quoteIdentifier(table)}`)
    }

    for (const table of TABLES_IN_ORDER) {
      const rows = backup.tables?.[table] ?? []
      for (const row of rows) {
        const columns = Object.keys(row)
        if (columns.length === 0) continue
        const placeholders = columns.map(() => '?').join(', ')
        const values = columns.map((column) => row[column])
        await tx.driver.run(
          `INSERT INTO ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(', ')}) VALUES (${placeholders})`,
          values as never[],
        )
      }
    }
  })

  database.events.emit('products.changed')
  database.events.emit('orders.changed')
  database.events.emit('shifts.changed')
  database.events.emit('outbox.changed')
}
