import Fastify from 'fastify'
import { checkServerDatabase, closeApiDatabase, databaseUrl, setupServerDatabase } from './db.ts'

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
})

app.get('/health/live', async () => ({
  status: 'ok',
  service: 'jualinaja-api',
}))

app.get('/health/ready', async (_request, reply) => {
  try {
    const database = await checkServerDatabase()
    return {
      status: 'ok',
      checks: { api: 'ok', database: 'ok' },
      latencyMs: database.latencyMs,
    }
  } catch (error) {
    reply.code(503)
    return {
      status: 'degraded',
      checks: { api: 'ok', database: 'down' },
      error:
        error instanceof Error && error.message.length > 0
          ? error.message
          : 'Database tidak bisa dihubungi',
    }
  }
})

app.get('/v1/meta', async () => ({
  name: 'Jualinaja',
  version: '0.0.0',
  stage: 'F4',
  database: databaseUrl().replace(/:\/\/[^@]+@/, '://***@'),
}))

app.addHook('onClose', async () => {
  await closeApiDatabase()
})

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
