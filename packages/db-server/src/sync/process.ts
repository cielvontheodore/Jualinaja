import type { SyncCommandEnvelope } from '@jualinaja/shared'
import { and, eq } from 'drizzle-orm'
import type { ServerOrm } from '../database.ts'
import type { ActiveDevice } from '../repositories/devices.ts'
import { mutationLog } from '../schema.ts'
import { SyncCommandError } from './errors.ts'
import { applyCommand } from './handlers.ts'

export type MutationStatus = 'applied' | 'duplicate' | 'conflict' | 'rejected' | 'unsupported'

export interface MutationResult {
  readonly id: string
  readonly status: MutationStatus
  readonly code?: string
  readonly message?: string
  readonly data?: Record<string, unknown>
}

function errorStatus(code: string): MutationStatus {
  if (code === 'CONFLICT') return 'conflict'
  if (code === 'UNSUPPORTED') return 'unsupported'
  return 'rejected'
}

async function recordFailure(
  orm: ServerOrm,
  command: SyncCommandEnvelope,
  status: MutationStatus,
  error: SyncCommandError,
  now: number,
): Promise<void> {
  await orm
    .insert(mutationLog)
    .values({
      mutationId: command.id,
      businessId: command.businessId,
      deviceId: command.deviceId,
      type: command.type,
      status: 'failed',
      response: {
        status,
        code: error.code,
        message: error.message,
        ...(error.data ? { data: error.data } : {}),
      },
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
}

export async function processSyncCommand(
  orm: ServerOrm,
  device: ActiveDevice,
  command: SyncCommandEnvelope,
  now = Date.now(),
): Promise<MutationResult> {
  if (command.businessId !== device.businessId || command.deviceId !== device.id) {
    throw new SyncCommandError('FORBIDDEN', 'Mutation bukan milik device ini')
  }

  const [existing] = await orm
    .select()
    .from(mutationLog)
    .where(eq(mutationLog.mutationId, command.id))
    .limit(1)

  if (existing) {
    if (existing.businessId !== device.businessId) {
      return {
        id: command.id,
        status: 'rejected',
        code: 'FORBIDDEN',
        message: 'Mutation ID sudah dipakai bisnis lain',
      }
    }
    return {
      id: command.id,
      status: 'duplicate',
      data: (existing.response ?? undefined) as Record<string, unknown> | undefined,
    }
  }

  try {
    const data = await orm.transaction(async (tx) => {
      const result = await applyCommand(
        { tx, device, now, commandId: command.id },
        command.type,
        command.payload,
      )
      await tx.insert(mutationLog).values({
        mutationId: command.id,
        businessId: command.businessId,
        deviceId: command.deviceId,
        type: command.type,
        status: 'applied',
        response: result,
        createdAt: now,
        updatedAt: now,
      })
      return result
    })

    return { id: command.id, status: 'applied', data }
  } catch (error) {
    if (error instanceof SyncCommandError) {
      const status = errorStatus(error.code)
      await recordFailure(orm, command, status, error, now)
      return {
        id: command.id,
        status,
        code: error.code,
        message: error.message,
        ...(error.data ? { data: error.data } : {}),
      }
    }

    await orm
      .insert(mutationLog)
      .values({
        mutationId: command.id,
        businessId: command.businessId,
        deviceId: command.deviceId,
        type: command.type,
        status: 'failed',
        response: { status: 'rejected', code: 'INTERNAL', message: 'Gagal memproses command' },
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()

    return {
      id: command.id,
      status: 'rejected',
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Gagal memproses command',
    }
  }
}

export async function mutationAlreadyApplied(
  orm: ServerOrm,
  mutationId: string,
  businessId: string,
): Promise<boolean> {
  const [row] = await orm
    .select({ id: mutationLog.mutationId })
    .from(mutationLog)
    .where(and(eq(mutationLog.mutationId, mutationId), eq(mutationLog.businessId, businessId)))
    .limit(1)
  return Boolean(row)
}
