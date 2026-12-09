import { uuidv7 } from '@jualinaja/core'
import { and, eq } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { outbox, outlets } from '../schema.ts'
import { writeAudit } from './audit.ts'

export interface UpdateOutletInput {
  readonly outletId: string
  readonly businessId: string
  readonly baseVersion: number
  readonly name: string
  readonly address?: string | null
  readonly phone?: string | null
  readonly taxMode: 'inclusive' | 'exclusive'
  readonly serviceChargeBps: number
  readonly roundingTo: number
  readonly receiptSettings?: Record<string, unknown> | null
  readonly userId: string
  readonly now?: number
}

export interface UpdateOutletResult {
  readonly outletId: string
  readonly version: number
}

export interface OutletSettings {
  readonly id: string
  readonly businessId: string
  readonly code: string
  readonly name: string
  readonly address: string | null
  readonly phone: string | null
  readonly taxMode: 'inclusive' | 'exclusive'
  readonly serviceChargeBps: number
  readonly roundingTo: number
  readonly receiptSettings: Record<string, unknown> | null
  readonly version: number
}

export async function getOutlet(
  database: Database,
  outletId: string,
): Promise<OutletSettings | null> {
  const [row] = await database.orm
    .select({
      id: outlets.id,
      businessId: outlets.businessId,
      code: outlets.code,
      name: outlets.name,
      address: outlets.address,
      phone: outlets.phone,
      taxMode: outlets.taxMode,
      serviceChargeBps: outlets.serviceChargeBps,
      roundingTo: outlets.roundingTo,
      receiptSettings: outlets.receiptSettings,
      version: outlets.version,
    })
    .from(outlets)
    .where(eq(outlets.id, outletId))
    .limit(1)
  return row ?? null
}

function cleanText(value: string | null | undefined): string | null {
  const text = value?.trim()
  return text && text.length > 0 ? text : null
}

export async function updateOutlet(
  database: Database,
  input: UpdateOutletInput,
): Promise<UpdateOutletResult> {
  const name = input.name.trim()
  if (name.length === 0) throw new Error('Nama outlet wajib diisi')
  if (!Number.isInteger(input.serviceChargeBps) || input.serviceChargeBps < 0) {
    throw new Error('Service charge tidak valid')
  }
  if (!Number.isInteger(input.roundingTo) || input.roundingTo < 0) {
    throw new Error('Pembulatan tidak valid')
  }

  const now = input.now ?? Date.now()

  const result = await database.transaction(async (tx) => {
    const [existing] = await tx.orm
      .select()
      .from(outlets)
      .where(and(eq(outlets.id, input.outletId), eq(outlets.businessId, input.businessId)))
      .limit(1)
    if (!existing) throw new Error('Outlet tidak ditemukan')
    if (existing.version !== input.baseVersion) {
      throw new Error('Outlet sudah berubah. Muat ulang dulu.')
    }

    const version = existing.version + 1
    const values = {
      name,
      address: cleanText(input.address),
      phone: cleanText(input.phone),
      taxMode: input.taxMode,
      serviceChargeBps: input.serviceChargeBps,
      roundingTo: input.roundingTo,
      receiptSettings: input.receiptSettings ?? existing.receiptSettings,
      version,
      updatedAt: now,
    }
    await tx.orm.update(outlets).set(values).where(eq(outlets.id, input.outletId))

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `outlet-${input.outletId}-${version}`,
      type: 'outlet.update',
      payload: {
        baseVersion: input.baseVersion,
        outlet: {
          id: input.outletId,
          businessId: input.businessId,
          code: existing.code,
          name: values.name,
          address: values.address,
          phone: values.phone,
          taxMode: values.taxMode,
          serviceChargeBps: values.serviceChargeBps,
          roundingTo: values.roundingTo,
          receiptSettings: values.receiptSettings,
          version,
          updatedAt: now,
        },
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    })

    await writeAudit(tx.orm, {
      businessId: input.businessId,
      outletId: input.outletId,
      userId: input.userId,
      action: 'outlet.update',
      entity: 'outlet',
      entityId: input.outletId,
      detail: { name: values.name, version },
      now,
    })

    return { outletId: input.outletId, version }
  })

  database.events.emit('products.changed')
  database.events.emit('outbox.changed')
  return result
}
