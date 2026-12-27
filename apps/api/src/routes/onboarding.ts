import { getOwnerContext, onboardOwner } from '@jualinaja/db-server'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { getAuthSession } from '../auth.ts'
import { getServerDatabase } from '../db.ts'

const onboardSchema = z.object({
  businessName: z.string().trim().min(1).max(120),
  outletCode: z
    .string()
    .trim()
    .min(1)
    .max(12)
    .regex(/^[A-Za-z0-9-]+$/, 'Kode outlet hanya huruf, angka, dan tanda hubung'),
  outletName: z.string().trim().min(1).max(120),
})

export function registerOnboardingRoutes(app: FastifyInstance): void {
  app.post(
    '/v1/onboarding',
    { preHandler: app.rateLimit('onboarding') },
    async (request, reply) => {
      const session = await getAuthSession(request.headers)
      if (!session) return reply.code(401).send({ error: 'Belum login' })

      const parsed = onboardSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Nama bisnis, kode outlet, dan nama outlet wajib diisi',
        })
      }

      const database = getServerDatabase()
      const context = await onboardOwner(database.orm, {
        authUserId: session.user.id,
        name: session.user.name,
        email: session.user.email,
        businessName: parsed.data.businessName,
        outletCode: parsed.data.outletCode.toUpperCase(),
        outletName: parsed.data.outletName,
      })

      return {
        userId: context.userId,
        businessId: context.businessId,
        outletId: context.outletId,
        role: context.role,
      }
    },
  )

  app.get('/v1/me', async (request, reply) => {
    const session = await getAuthSession(request.headers)
    if (!session) return reply.code(401).send({ error: 'Belum login' })

    const context = await getOwnerContext(getServerDatabase().orm, session.user.id)
    return {
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      },
      onboarding: context
        ? {
            businessId: context.businessId,
            outletId: context.outletId,
            role: context.role,
          }
        : null,
    }
  })
}
