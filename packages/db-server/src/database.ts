import { fileURLToPath } from 'node:url'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import * as schema from './schema.ts'

export type ServerOrm = NodePgDatabase<typeof schema>

export interface ServerDatabase {
  readonly pool: Pool
  readonly orm: ServerOrm
}

export interface OpenServerDatabaseOptions {
  readonly connectionString: string
  readonly maxConnections?: number
  readonly connectionTimeoutMs?: number
}

export function createServerDatabase(options: OpenServerDatabaseOptions): ServerDatabase {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 10,
    connectionTimeoutMillis: options.connectionTimeoutMs ?? 5_000,
  })
  return { pool, orm: drizzle(pool, { schema }) }
}

const MIGRATIONS_FOLDER = fileURLToPath(new URL('../migrations', import.meta.url))

export async function migrateServerDatabase(database: ServerDatabase): Promise<void> {
  await migrate(database.orm, { migrationsFolder: MIGRATIONS_FOLDER })
}

export async function pingServerDatabase(database: ServerDatabase): Promise<void> {
  await database.pool.query('select 1')
}

export async function closeServerDatabase(database: ServerDatabase): Promise<void> {
  await database.pool.end()
}
