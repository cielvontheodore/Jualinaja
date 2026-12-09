import { type ActiveDevice, findActiveDeviceByTokenHash } from '@jualinaja/db-server'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { bearerToken } from './auth.ts'
import { getServerDatabase } from './db.ts'
import { hashSecret } from './secrets.ts'

export async function requireDevice(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<ActiveDevice | null> {
  const token = bearerToken(request.headers)
  if (!token) {
    reply.code(401).send({ error: 'Device token tidak ada' })
    return null
  }

  const device = await findActiveDeviceByTokenHash(getServerDatabase().orm, hashSecret(token))
  if (!device) {
    reply.code(401).send({ error: 'Device tidak aktif atau sudah dicabut' })
    return null
  }
  return device
}
