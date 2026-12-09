import { uuidv7 } from '@jualinaja/core'
import { and, eq } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { outbox, outlets, taxRates } from '../schema.ts'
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

export interface TaxRateSettings {
  readonly id: string
  readonly businessId: string
  readonly name: string
  readonly rateBps: number
  readonly isInclusive: boolean
  readonly isDefault: boolean
  readonly version: number
}

export async function getDefaultTaxRate(
  database: Database,
  businessId: string,
): Promise<TaxRateSettings | null> {
  const [row] = await database.orm
    .select({
      id: taxRates.id,
      businessId: taxRates.businessId,
      name: taxRates.name,
      rateBps: taxRates.rateBps,
      isInclusive: taxRates.isInclusive,
      isDefault: taxRates.isDefault,
      version: taxRates.version,
    })
    .from(taxRates)
    .where(and(eq(taxRates.businessId, businessId), eq(taxRates.isDefault, true)))
    .limit(1)
  return row ?? null
}

export interface UpdateTaxRateInput {
  readonly businessId: string
  readonly taxRateId: string
  readonly baseVersion: number
  readonly name: string
  readonly rateBps: number
  readonly isInclusive: boolean
  readonly userId: string
  readonly now?: number
}

export async function updateDefaultTaxRate(
  database: Database,
  input: UpdateTaxRateInput,
): Promise<TaxRateSettings> {
  const name = input.name.trim()
  if (name.length === 0) throw new Error('Nama pajak wajib diisi')
  if (!Number.isInteger(input.rateBps) || input.rateBps < 0 || input.rateBps > 10_000) {
    throw new Error('Tarif pajak tidak valid')
  }
  const now = input.now ?? Date.now()

  return database.transaction(async (tx) => {
    const [existing] = await tx.orm
      .select()
      .from(taxRates)
      .where(and(eq(taxRates.id, input.taxRateId), eq(taxRates.businessId, input.businessId)))
      .limit(1)
    if (!existing) throw new Error('Tarif pajak tidak ditemukan')
    if (existing.version !== input.baseVersion) {
      throw new Error('Tarif pajak sudah berubah. Muat ulang dulu.')
    }

    const version = existing.version + 1
    await tx.orm
      .update(taxRates)
      .set({
        name,
        rateBps: input.rateBps,
        isInclusive: input.isInclusive,
        version,
        updatedAt: now,
      })
      .where(eq(taxRates.id, input.taxRateId))

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `tax-${input.taxRateId}-${version}`,
      type: 'tax.update',
      payload: {
        baseVersion: input.baseVersion,
        taxRate: {
          id: input.taxRateId,
          businessId: input.businessId,
          name,
          rateBps: input.rateBps,
          isInclusive: input.isInclusive,
          isDefault: existing.isDefault,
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
      userId: input.userId,
      action: 'tax.update',
      entity: 'tax_rate',
      entityId: input.taxRateId,
      detail: { name, rateBps: input.rateBps, isInclusive: input.isInclusive },
      now,
    })

    return {
      id: input.taxRateId,
      businessId: input.businessId,
      name,
      rateBps: input.rateBps,
      isInclusive: input.isInclusive,
      isDefault: existing.isDefault,
      version,
    }
  })
}
