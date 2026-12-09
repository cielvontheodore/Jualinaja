import { buildApp } from './app.ts'
import { databaseUrl, setupServerDatabase } from './db.ts'

const app = buildApp({ logger: true })

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '0.0.0.0'

try {
  await setupServerDatabase()
  app.log.info({ databaseUrl: databaseUrl().replace(/:\/\/[^@]+@/, '://***@') }, 'database siap')
} catch (error) {
  app.log.warn(
    { error: error instanceof Error ? error.message : error },
    'database belum siap; API tetap berjalan dan readiness akan 503',
  )
}

try {
  await app.listen({ port, host })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
