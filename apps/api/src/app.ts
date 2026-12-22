import cors from '@fastify/cors'
import Fastify, { type FastifyInstance } from 'fastify'
import { isAllowedOrigin } from './cors.ts'
import { checkServerDatabase, closeApiDatabase, databaseUrl } from './db.ts'
import { registerAuthRoutes } from './routes/auth.ts'
import { registerCatalogRoutes } from './routes/catalog.ts'
import { registerDeviceRoutes } from './routes/devices.ts'
import { registerOnboardingRoutes } from './routes/onboarding.ts'
import { registerSyncRoutes } from './routes/sync.ts'

export interface BuildAppOptions {
  readonly logger?: boolean
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false })

  app.register(cors, {
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin))
    },
    credentials: true,
    maxAge: 600,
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

  registerAuthRoutes(app)
  registerOnboardingRoutes(app)
  registerDeviceRoutes(app)
  registerCatalogRoutes(app)
  registerSyncRoutes(app)

  app.addHook('onClose', async () => {
    await closeApiDatabase()
  })

  return app
}
