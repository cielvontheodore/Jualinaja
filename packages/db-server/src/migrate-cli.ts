import {
  closeServerDatabase,
  createServerDatabase,
  migrateServerDatabase,
  seedServerDatabase,
} from './index.ts'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error('DATABASE_URL belum diatur.')
  process.exit(1)
}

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
