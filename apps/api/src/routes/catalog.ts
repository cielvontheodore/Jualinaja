import {
  findActiveDeviceByTokenHash,
  getOutletBusinessId,
  getOwnerContext,
  listServerCategories,
  listServerProducts,
  touchDevice,
} from '@jualinaja/db-server'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { bearerToken, getAuthSession } from '../auth.ts'
import { getServerDatabase } from '../db.ts'
import { hashSecret } from '../secrets.ts'

const querySchema = z.object({
  outletId: z.string().min(1).optional(),
})

interface CatalogActor {
  readonly businessId: string
  readonly outletId: string
  readonly deviceId?: string
}

export function registerCatalogRoutes(app: FastifyInstance): void {
  app.get('/v1/catalog', { preHandler: app.rateLimit('catalog') }, async (request, reply) => {
    const parsed = querySchema.safeParse(request.query)
    if (!parsed.success) return reply.code(400).send({ error: 'Query tidak valid' })

    const database = getServerDatabase()
    const orm = database.orm
    const requestedOutletId = parsed.data.outletId
    const token = bearerToken(request.headers)
    let actor: CatalogActor | null = null

    if (token) {
      const device = await findActiveDeviceByTokenHash(orm, hashSecret(token))
      if (device) {
        if (requestedOutletId && requestedOutletId !== device.outletId) {
          return reply.code(403).send({ error: 'Outlet bukan milik device ini' })
        }
        actor = {
          businessId: device.businessId,
          outletId: device.outletId,
          deviceId: device.id,
        }
      }
    }

    if (!actor) {
      const session = await getAuthSession(request.headers)
      if (!session) return reply.code(401).send({ error: 'Belum login' })

      const context = await getOwnerContext(orm, session.user.id)
      if (!context) return reply.code(403).send({ error: 'Onboarding belum selesai' })

      const outletId = requestedOutletId ?? context.outletId
      if (!outletId) return reply.code(400).send({ error: 'Outlet belum tersedia' })

      const businessId = await getOutletBusinessId(orm, outletId)
      if (businessId !== context.businessId) {
        return reply.code(403).send({ error: 'Outlet bukan milik bisnis ini' })
      }

      actor = { businessId: context.businessId, outletId }
    }

    if (actor.deviceId) await touchDevice(orm, actor.deviceId)

    const [products, categories] = await Promise.all([
      listServerProducts(orm, {
        businessId: actor.businessId,
        outletId: actor.outletId,
      }),
      listServerCategories(orm, actor.businessId),
    ])

    return {
      outletId: actor.outletId,
      products,
      categories,
    }
  })
}
