import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { auth, authErrorMessage, authErrorStatus, getAuthSession } from '../auth.ts'

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(200),
})

const loginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(200),
})

function publicUser(user: {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly emailVerified: boolean
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
  }
}

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post(
    '/v1/auth/register',
    { preHandler: app.rateLimit('register') },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: 'Nama, email, dan password (min. 8 karakter) wajib diisi' })
      }

      try {
        const result = await auth.api.signUpEmail({ body: parsed.data })
        return { token: result.token, user: publicUser(result.user) }
      } catch (error) {
        return reply.code(authErrorStatus(error)).send({ error: authErrorMessage(error) })
      }
    },
  )

  app.post('/v1/auth/login', { preHandler: app.rateLimit('login') }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Email dan password wajib diisi' })
    }

    try {
      const result = await auth.api.signInEmail({ body: parsed.data })
      return { token: result.token, user: publicUser(result.user) }
    } catch (error) {
      return reply
        .code(authErrorStatus(error) === 401 ? 401 : 400)
        .send({ error: 'Email atau password salah' })
    }
  })

  app.get('/v1/auth/session', async (request, reply) => {
    const session = await getAuthSession(request.headers)
    if (!session) return reply.code(401).send({ error: 'Belum login' })
    return {
      user: publicUser(session.user),
      expiresAt: session.expiresAt,
    }
  })
}
