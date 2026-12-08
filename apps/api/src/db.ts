import {
  closeServerDatabase,
  createServerDatabase,
  migrateServerDatabase,
  pingServerDatabase,
  type ServerDatabase,
  seedServerDatabase,
} from '@jualinaja/db-server'

const DEFAULT_DATABASE_URL = 'postgres://jualinaja:jualinaja@localhost:5432/jualinaja'

let database: ServerDatabase | null = null
let setupPromise: Promise<void> | null = null

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL
}

export function getServerDatabase(): ServerDatabase {
  if (!database) database = createServerDatabase({ connectionString: databaseUrl() })
  return database
}

function shouldAutoMigrate(): boolean {
  return process.env.DB_AUTO_MIGRATE !== 'false'
}

function shouldSeed(): boolean {
  return process.env.DB_SEED === 'true'
}

/** Migrasi/seed sekali saat startup; kegagalan tidak mematikan API. */
export async function setupServerDatabase(): Promise<void> {
  if (!setupPromise) {
    setupPromise = (async () => {
      const server = getServerDatabase()
      if (shouldAutoMigrate()) await migrateServerDatabase(server)
      if (shouldSeed()) await seedServerDatabase(server)
    })().catch((error: unknown) => {
      setupPromise = null
      throw error
    })
  }
  return setupPromise
}

export async function checkServerDatabase(): Promise<{ latencyMs: number }> {
  const started = performance.now()
  await pingServerDatabase(getServerDatabase())
  return { latencyMs: Math.round(performance.now() - started) }
}

export async function closeApiDatabase(): Promise<void> {
  if (!database) return
  const current = database
  database = null
  setupPromise = null
  await closeServerDatabase(current)
}
