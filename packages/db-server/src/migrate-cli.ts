import {
  closeServerDatabase,
  createServerDatabase,
  migrateServerDatabase,
  seedServerDatabase,
} from './index.ts'

const DEFAULT_DATABASE_URL = 'postgres://jualinaja:jualinaja@localhost:5432/jualinaja'
const connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL

const database = createServerDatabase({ connectionString })
try {
  await migrateServerDatabase(database)
  console.log('Migrasi server selesai.')
  if (process.argv.includes('--seed')) {
    const result = await seedServerDatabase(database)
    console.log(result.seeded ? 'Seed demo dimasukkan.' : 'Database sudah berisi data.')
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await closeServerDatabase(database)
}
