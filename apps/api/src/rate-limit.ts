import type { FastifyReply, FastifyRequest } from 'fastify'

export interface RateLimitRule {
  readonly max: number
  readonly windowMs: number
}

export interface RateLimitConfig {
  readonly register: RateLimitRule
  readonly login: RateLimitRule
  readonly pairings: RateLimitRule
  readonly pair: RateLimitRule
  readonly onboarding: RateLimitRule
  readonly sync: RateLimitRule
  readonly catalog: RateLimitRule
}

export type RateLimitScope = keyof RateLimitConfig

export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  register: { max: 20, windowMs: 60 * 60 * 1_000 },
  login: { max: 10, windowMs: 5 * 60 * 1_000 },
  pairings: { max: 30, windowMs: 10 * 60 * 1_000 },
  pair: { max: 30, windowMs: 10 * 60 * 1_000 },
  onboarding: { max: 20, windowMs: 60 * 60 * 1_000 },
  sync: { max: 600, windowMs: 60 * 1_000 },
  catalog: { max: 300, windowMs: 60 * 1_000 },
}

function envRule(scope: RateLimitScope, fallback: RateLimitRule): RateLimitRule {
  const prefix = `RATE_LIMIT_${scope.toUpperCase()}`
  const max = Number.parseInt(process.env[`${prefix}_MAX`] ?? '', 10)
  const windowMs = Number.parseInt(process.env[`${prefix}_WINDOW_MS`] ?? '', 10)
  return {
    max: Number.isFinite(max) && max > 0 ? max : fallback.max,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : fallback.windowMs,
  }
}

export function rateLimitConfigFromEnv(): RateLimitConfig {
  return {
    register: envRule('register', DEFAULT_RATE_LIMITS.register),
    login: envRule('login', DEFAULT_RATE_LIMITS.login),
    pairings: envRule('pairings', DEFAULT_RATE_LIMITS.pairings),
    pair: envRule('pair', DEFAULT_RATE_LIMITS.pair),
    onboarding: envRule('onboarding', DEFAULT_RATE_LIMITS.onboarding),
    sync: envRule('sync', DEFAULT_RATE_LIMITS.sync),
    catalog: envRule('catalog', DEFAULT_RATE_LIMITS.catalog),
  }
}

interface Bucket {
  count: number
  resetAt: number
}

export function createRateLimitMiddleware(
  config: RateLimitConfig,
): (scope: RateLimitScope) => (request: FastifyRequest, reply: FastifyReply) => Promise<void> {
  const buckets = new Map<string, Bucket>()

  return (scope) => {
    const rule = config[scope]
    return async (request, reply) => {
      if (process.env.RATE_LIMIT_DISABLED === 'true') return

      const now = Date.now()
      const key = `${scope}:${request.ip || 'unknown'}`
      let bucket = buckets.get(key)
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + rule.windowMs }
        buckets.set(key, bucket)
      }
      bucket.count += 1

      if (buckets.size > 10_000) {
        for (const [entryKey, entry] of buckets) {
          if (entry.resetAt <= now) buckets.delete(entryKey)
        }
      }

      reply.header('X-RateLimit-Limit', String(rule.max))
      reply.header('X-RateLimit-Remaining', String(Math.max(0, rule.max - bucket.count)))

      if (bucket.count > rule.max) {
        const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1_000))
        reply.header('Retry-After', String(retryAfter))
        reply.code(429).send({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' })
      }
    }
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    rateLimit(
      scope: RateLimitScope,
    ): (request: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}
