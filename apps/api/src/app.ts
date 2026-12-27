import cors from '@fastify/cors'
import Fastify, { type FastifyInstance } from 'fastify'
import { isAllowedOrigin } from './cors.ts'
import { checkServerDatabase, closeApiDatabase, databaseUrl } from './db.ts'
import { getMetrics } from './metrics.ts'
import {
  createRateLimitMiddleware,
  type RateLimitConfig,
  rateLimitConfigFromEnv,
} from './rate-limit.ts'
import { registerAuthRoutes } from './routes/auth.ts'
import { registerCatalogRoutes } from './routes/catalog.ts'
import { registerDeviceRoutes } from './routes/devices.ts'
import { registerOnboardingRoutes } from './routes/onboarding.ts'
import { registerSyncRoutes } from './routes/sync.ts'

export interface BuildAppOptions {
  readonly logger?: boolean
  readonly rateLimit?: Partial<RateLimitConfig>
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: process.env.TRUST_PROXY === 'true',
  })

  app.decorate(
    'rateLimit',
    createRateLimitMiddleware({ ...rateLimitConfigFromEnv(), ...options.rateLimit }),
  )

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    reply.header('X-Frame-Options', 'DENY')
    return payload
  })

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

  app.get('/health/metrics', async () => ({
    status: 'ok',
    service: 'jualinaja-api',
    ...getMetrics(),
  }))

  app.get('/v1/meta', async () => ({
    name: 'Jualinaja',
    version: '1.0.0',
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
