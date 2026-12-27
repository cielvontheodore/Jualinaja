import { uuidv7 } from '@jualinaja/core'
import {
  consumeDevicePairing,
  createDevicePairing,
  getOutletBusinessId,
  getOwnerContext,
  hasPendingPairingCodeHash,
  listDevices,
  type OwnerContext,
  revokeDevice,
} from '@jualinaja/db-server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { type AuthSession, getAuthSession } from '../auth.ts'
import { getServerDatabase } from '../db.ts'
import { createDeviceToken, createPairingCode, hashSecret } from '../secrets.ts'

const PAIRING_TTL_MS = 10 * 60 * 1_000

const platformSchema = z.enum(['web', 'tauri', 'capacitor'])

const createPairingSchema = z.object({
  outletId: z.string().min(1).optional(),
  name: z.string().trim().max(120).optional(),
  platform: platformSchema.default('web'),
})

const claimPairingSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kode pairing harus 6 digit'),
  name: z.string().trim().min(1).max(120),
  platform: platformSchema.default('web'),
  appVersion: z.string().trim().max(40).optional(),
})

async function requireOwner(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<{ session: AuthSession; context: OwnerContext } | null> {
  const session = await getAuthSession(request.headers)
  if (!session) {
    reply.code(401).send({ error: 'Belum login' })
    return null
  }

  const context = await getOwnerContext(getServerDatabase().orm, session.user.id)
  if (!context) {
    reply.code(403).send({ error: 'Onboarding belum selesai' })
    return null
  }
  if (context.role !== 'owner' && context.role !== 'admin') {
    reply.code(403).send({ error: 'Hanya owner/admin yang bisa mengelola perangkat' })
    return null
  }

  return { session, context }
}

export function registerDeviceRoutes(app: FastifyInstance): void {
  app.post(
    '/v1/devices/pairings',
    { preHandler: app.rateLimit('pairings') },
    async (request, reply) => {
      const actor = await requireOwner(request, reply)
      if (!actor) return

      const parsed = createPairingSchema.safeParse(request.body)
      if (!parsed.success) return reply.code(400).send({ error: 'Data pairing tidak valid' })

      const outletId = parsed.data.outletId ?? actor.context.outletId
      if (!outletId) return reply.code(400).send({ error: 'Outlet belum tersedia' })

      const businessId = await getOutletBusinessId(getServerDatabase().orm, outletId)
      if (businessId !== actor.context.businessId) {
        return reply.code(403).send({ error: 'Outlet bukan milik bisnis ini' })
      }

      const orm = getServerDatabase().orm
      const now = Date.now()
      let code = ''
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const candidate = createPairingCode()
        if (!(await hasPendingPairingCodeHash(orm, hashSecret(candidate), now))) {
          code = candidate
          break
        }
      }
      if (!code) {
        return reply.code(503).send({ error: 'Gagal membuat kode pairing unik. Coba lagi.' })
      }
      const expiresAt = now + PAIRING_TTL_MS

      await createDevicePairing(orm, {
        id: uuidv7(now),
        businessId: actor.context.businessId,
        outletId,
        codeHash: hashSecret(code),
        name: parsed.data.name ?? null,
        platform: parsed.data.platform,
        createdBy: actor.session.user.id,
        expiresAt,
        now,
      })

      return {
        code,
        expiresAt,
        qrPayload: `jualinaja://pair?code=${code}`,
      }
    },
  )

  app.post('/v1/devices/pair', { preHandler: app.rateLimit('pair') }, async (request, reply) => {
    const parsed = claimPairingSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Data pairing tidak valid',
      })
    }

    const now = Date.now()
    const token = createDeviceToken()
    const deviceId = uuidv7(now)

    const paired = await consumeDevicePairing(getServerDatabase().orm, {
      codeHash: hashSecret(parsed.data.code),
      deviceId,
      tokenHash: hashSecret(token),
      name: parsed.data.name,
      platform: parsed.data.platform,
      appVersion: parsed.data.appVersion ?? null,
      now,
    })

    if (!paired) {
      return reply.code(400).send({ error: 'Kode pairing tidak valid atau sudah kedaluwarsa' })
    }

    return {
      deviceId: paired.deviceId,
      deviceName: paired.name,
      businessId: paired.businessId,
      outletId: paired.outletId,
      token,
    }
  })

  app.get('/v1/devices', async (request, reply) => {
    const actor = await requireOwner(request, reply)
    if (!actor) return
    return {
      devices: await listDevices(getServerDatabase().orm, actor.context.businessId),
    }
  })

  app.delete('/v1/devices/:id', async (request, reply) => {
    const actor = await requireOwner(request, reply)
    if (!actor) return

    const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
    if (!params.success) return reply.code(400).send({ error: 'ID device tidak valid' })

    const revoked = await revokeDevice(getServerDatabase().orm, {
      deviceId: params.data.id,
      businessId: actor.context.businessId,
    })
    if (!revoked) return reply.code(404).send({ error: 'Device tidak ditemukan' })
    return { revoked: true }
  })
}
