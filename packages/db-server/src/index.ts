import type { ServerDatabase } from './database.ts'
import { closeServerDatabase, createServerDatabase, migrateServerDatabase } from './database.ts'
import { type ServerSeedOptions, seedServerDatabase } from './seed.ts'

export * from './database.ts'
export * from './repositories/accounts.ts'
export * from './repositories/catalog.ts'
export * from './repositories/devices.ts'
export * from './schema.ts'
export * from './seed.ts'
export * from './sync/errors.ts'
export * from './sync/events.ts'
export * from './sync/process.ts'
export * from './sync/types.ts'

export interface OpenServerDatabaseOptions {
  readonly connectionString: string
  readonly maxConnections?: number
  readonly migrate?: boolean
  readonly seed?: boolean
  readonly seedOptions?: ServerSeedOptions
}

export async function openServerDatabase(
  options: OpenServerDatabaseOptions,
): Promise<ServerDatabase> {
  const database = createServerDatabase(options)
  try {
    if (options.migrate !== false) await migrateServerDatabase(database)
    if (options.seed) await seedServerDatabase(database, options.seedOptions)
    return database
  } catch (error) {
    await closeServerDatabase(database)
    throw error
  }
}
