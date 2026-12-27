import {
  changeLog,
  getServerBusiness,
  listServerCategories,
  listServerProducts,
  memberships,
  outlets,
  processSyncCommand,
  SyncCommandError,
  settings,
  stockLevels,
  subscribeSyncEvents,
  taxRates,
  users,
} from '@jualinaja/db-server'
import { syncCommandSchema } from '@jualinaja/shared'
import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { isAllowedOrigin } from '../cors.ts'
import { getServerDatabase } from '../db.ts'
import { requireDevice } from '../device-auth.ts'
import {
  recordMutationOutcome,
  recordPull,
  recordPush,
  recordStreamClose,
  recordStreamEvent,
  recordStreamOpen,
} from '../metrics.ts'

const pushSchema = z.object({
  mutations: z.array(syncCommandSchema).min(1).max(50),
})

const pullSchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
})

export function registerSyncRoutes(app: FastifyInstance): void {
  app.post('/v1/sync/push', { preHandler: app.rateLimit('sync') }, async (request, reply) => {
    const device = await requireDevice(request, reply)
    if (!device) return

    const parsed = pushSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Batch mutation tidak valid',
      })
    }

    const orm = getServerDatabase().orm
    const results = []
    recordPush(parsed.data.mutations.length)

    for (const command of parsed.data.mutations) {
      try {
        const result = await processSyncCommand(orm, device, command)
        recordMutationOutcome(result.status)
        results.push(result)
      } catch (error) {
        if (error instanceof SyncCommandError) {
          recordMutationOutcome('rejected')
          results.push({
            id: command.id,
            status: 'rejected',
            code: error.code,
            message: error.message,
          })
          continue
        }
        throw error
      }
    }

    request.log.info(
      {
        deviceId: device.id,
        mutations: parsed.data.mutations.length,
        applied: results.filter((item) => item.status === 'applied').length,
        rejected: results.filter((item) => item.status === 'rejected').length,
        conflicts: results.filter((item) => item.status === 'conflict').length,
      },
      'sync push',
    )

    return { results, serverTime: Date.now() }
  })

  app.get('/v1/sync/pull', { preHandler: app.rateLimit('sync') }, async (request, reply) => {
    const device = await requireDevice(request, reply)
    if (!device) return

    const parsed = pullSchema.safeParse(request.query)
    if (!parsed.success) return reply.code(400).send({ error: 'Query pull tidak valid' })

    const rows = await getServerDatabase()
      .orm.select({
        seq: changeLog.seq,
        entity: changeLog.entity,
        rowId: changeLog.rowId,
        op: changeLog.op,
        version: changeLog.version,
        payload: changeLog.payload,
        createdAt: changeLog.createdAt,
        deviceId: changeLog.deviceId,
      })
      .from(changeLog)
      .where(and(eq(changeLog.businessId, device.businessId), gt(changeLog.seq, parsed.data.since)))
      .orderBy(asc(changeLog.seq))
      .limit(parsed.data.limit)

    const changes = rows
      .filter((row) => row.deviceId === null || row.deviceId !== device.id)
      .map(({ deviceId: _deviceId, ...row }) => row)
    recordPull(changes.length)
    const last = rows.at(-1)
    return {
      changes,
      nextCursor: last?.seq ?? parsed.data.since,
      hasMore: rows.length === parsed.data.limit,
    }
  })

  app.get('/v1/sync/stream', { preHandler: app.rateLimit('sync') }, async (request, reply) => {
    const device = await requireDevice(request, reply)
    if (!device) return

    reply.hijack()
    const response = reply.raw
    const origin = request.headers.origin
    const headers: Record<string, string> = {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    }
    if (origin && isAllowedOrigin(origin)) {
      headers['access-control-allow-origin'] = origin
      headers['access-control-allow-credentials'] = 'true'
      headers.vary = 'Origin'
    }
    response.writeHead(200, headers)
    response.write('retry: 5000\n\n')
    recordStreamOpen()

    const unsubscribe = subscribeSyncEvents(device.businessId, () => {
      recordStreamEvent()
      response.write('event: change\ndata: {}\n\n')
    })
    const heartbeat = setInterval(() => {
      response.write(': ping\n\n')
    }, 25_000)

    let closed = false
    function cleanup() {
      if (closed) return
      closed = true
      clearInterval(heartbeat)
      unsubscribe()
      recordStreamClose()
      response.end()
    }

    request.raw.on('close', cleanup)
    request.raw.on('error', cleanup)
  })

  app.get('/v1/sync/bootstrap', { preHandler: app.rateLimit('sync') }, async (request, reply) => {
    const device = await requireDevice(request, reply)
    if (!device) return

    const database = getServerDatabase()
    const orm = database.orm

    const [
      products,
      categories,
      outletRows,
      userRows,
      settingRows,
      levelRows,
      cursorRows,
      business,
      taxRows,
    ] = await Promise.all([
      listServerProducts(orm, {
        businessId: device.businessId,
        outletId: device.outletId,
      }),
      listServerCategories(orm, device.businessId),
      orm
        .select({
          id: outlets.id,
          code: outlets.code,
          name: outlets.name,
          address: outlets.address,
          taxMode: outlets.taxMode,
          serviceChargeBps: outlets.serviceChargeBps,
          roundingTo: outlets.roundingTo,
          isActive: outlets.isActive,
        })
        .from(outlets)
        .where(and(eq(outlets.businessId, device.businessId), isNull(outlets.deletedAt))),
      orm
        .select({ id: users.id, name: users.name, status: users.status })
        .from(users)
        .innerJoin(memberships, eq(users.id, memberships.userId))
        .where(eq(memberships.businessId, device.businessId)),
      orm
        .select({
          scope: settings.scope,
          scopeId: settings.scopeId,
          key: settings.key,
          value: settings.value,
          updatedAt: settings.updatedAt,
        })
        .from(settings)
        .where(
          or(
            eq(settings.scopeId, device.businessId),
            eq(settings.scopeId, device.outletId),
            eq(settings.scopeId, device.id),
          ),
        ),
      orm
        .select({
          productId: stockLevels.productId,
          variantId: stockLevels.variantId,
          qty: stockLevels.qty,
        })
        .from(stockLevels)
        .where(eq(stockLevels.outletId, device.outletId)),
      orm
        .select({ cursor: sql<number>`coalesce(max(${changeLog.seq}), 0)` })
        .from(changeLog)
        .where(eq(changeLog.businessId, device.businessId)),
      getServerBusiness(orm, device.businessId),
      orm
        .select({
          id: taxRates.id,
          name: taxRates.name,
          rateBps: taxRates.rateBps,
          isInclusive: taxRates.isInclusive,
          isDefault: taxRates.isDefault,
          version: taxRates.version,
        })
        .from(taxRates)
        .where(eq(taxRates.businessId, device.businessId)),
    ])

    return {
      device: { id: device.id, name: device.name, outletId: device.outletId },
      business,
      cursor: Number(cursorRows[0]?.cursor ?? 0),
      products,
      categories,
      outlets: outletRows,
      users: userRows,
      settings: settingRows,
      stockLevels: levelRows,
      taxRates: taxRows,
    }
  })
}
