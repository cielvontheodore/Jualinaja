import type { SqliteDriver } from './driver.ts'
import { EventBus } from './events.ts'
import { migrate } from './migrate.ts'
import { createOrm, type Orm } from './orm.ts'
import { type SeedOptions, type SeedResult, seedDemoData } from './seed.ts'

export interface DbContext {
  readonly driver: SqliteDriver
  readonly orm: Orm
  readonly events: EventBus
}

export interface OpenDatabaseOptions {
  readonly migrate?: boolean
  readonly seed?: boolean
  readonly seedOptions?: SeedOptions
}

export class Database {
  readonly driver: SqliteDriver
  readonly orm: Orm
  readonly events = new EventBus()

  constructor(driver: SqliteDriver) {
    this.driver = driver
    this.orm = createOrm(driver)
  }

  async migrate(): Promise<{ applied: string[] }> {
    return migrate(this.driver)
  }

  async seed(options: SeedOptions = {}): Promise<SeedResult> {
    return seedDemoData(this.driver, options)
  }

  /** Transaksi dengan ORM yang terikat ke koneksi transaksi yang sama. */
  async transaction<T>(fn: (ctx: DbContext) => Promise<T>): Promise<T> {
    return this.driver.transaction(async (tx) =>
      fn({ driver: tx, orm: createOrm(tx), events: this.events }),
    )
  }

  async close(): Promise<void> {
    await this.driver.close()
  }
}

export async function openDatabase(
  driver: SqliteDriver,
  options: OpenDatabaseOptions = {},
): Promise<Database> {
  const database = new Database(driver)
  if (options.migrate !== false) await database.migrate()
  if (options.seed) await database.seed(options.seedOptions)
  return database
}
