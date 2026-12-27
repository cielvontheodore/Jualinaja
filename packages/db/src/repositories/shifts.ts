import { expectedCash, closeShift as summarizeClose, uuidv7 } from '@jualinaja/core'
import { and, eq, sql } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { cashMovements, orders, outbox, payments, refunds, shifts } from '../schema.ts'
import { writeAudit } from './audit.ts'

export interface ActiveShift {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly openedBy: string
  readonly openedAt: number
  readonly openingFloat: number
  readonly status: 'open' | 'closed'
  readonly note: string | null
}

export interface OpenShiftInput {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly userId: string
  readonly openingFloat: number
  readonly now?: number
  readonly note?: string
}

export interface CloseShiftInput {
  readonly shiftId: string
  readonly userId: string
  readonly countedCash: number
  readonly now?: number
  readonly note?: string
}

export interface ShiftCloseSummary {
  readonly shiftId: string
  readonly expectedCash: number
  readonly countedCash: number
  readonly difference: number
  readonly status: 'balanced' | 'over' | 'short'
}

export interface ShiftCashSummary {
  readonly openingFloat: number
  readonly cashSales: number
  readonly cashIn: number
  readonly cashOut: number
  readonly expectedCash: number
}

export async function getActiveShift(
  database: Pick<Database, 'orm'>,
  input: { readonly deviceId: string },
): Promise<ActiveShift | null> {
  const [row] = await database.orm
    .select({
      id: shifts.id,
      businessId: shifts.businessId,
      outletId: shifts.outletId,
      deviceId: shifts.deviceId,
      openedBy: shifts.openedBy,
      openedAt: shifts.openedAt,
      openingFloat: shifts.openingFloat,
      status: shifts.status,
      note: shifts.note,
    })
    .from(shifts)
    .where(and(eq(shifts.deviceId, input.deviceId), eq(shifts.status, 'open')))
    .limit(1)

  return row ?? null
}

export async function getShiftSummary(
  database: Pick<Database, 'orm'>,
  shiftId: string,
): Promise<ShiftCashSummary> {
  const [shift] = await database.orm
    .select({ openingFloat: shifts.openingFloat })
    .from(shifts)
    .where(eq(shifts.id, shiftId))
    .limit(1)

  if (!shift) throw new Error('Shift tidak ditemukan')

  const [cashSalesRow] = await database.orm
    .select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)` })
    .from(payments)
    .innerJoin(orders, eq(payments.orderId, orders.id))
    .where(
      and(
        eq(orders.shiftId, shiftId),
        eq(orders.status, 'completed'),
        eq(payments.method, 'cash'),
        eq(payments.status, 'paid'),
      ),
    )

  const [cashRefundRow] = await database.orm
    .select({ total: sql<number>`coalesce(sum(${refunds.amount}), 0)` })
    .from(refunds)
    .where(and(eq(refunds.shiftId, shiftId), eq(refunds.method, 'cash')))

  const movements = await database.orm
    .select({ type: cashMovements.type, amount: cashMovements.amount })
    .from(cashMovements)
    .where(eq(cashMovements.shiftId, shiftId))

  const movementTotals = movements.reduce(
    (totals, movement) => {
      if (movement.type === 'in') totals.cashIn += movement.amount
      else totals.cashOut += movement.amount
      return totals
    },
    { cashIn: 0, cashOut: 0 },
  )

  const cashSales = cashSalesRow?.total ?? 0
  const cashRefunds = cashRefundRow?.total ?? 0
  return {
    openingFloat: shift.openingFloat,
    cashSales,
    cashIn: movementTotals.cashIn,
    cashOut: movementTotals.cashOut,
    expectedCash: expectedCash({
      openingFloat: shift.openingFloat,
      cashSales,
      cashRefunds,
      cashIn: movementTotals.cashIn,
      cashOut: movementTotals.cashOut,
    }),
  }
}

function assertAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer, got ${value}`)
  }
}

export async function openShift(database: Database, input: OpenShiftInput): Promise<ActiveShift> {
  assertAmount(input.openingFloat, 'openingFloat')
  if (input.openingFloat < 0) throw new Error('Kas awal tidak boleh negatif')

  const now = input.now ?? Date.now()

  return database.transaction(async (tx) => {
    const [existing] = await tx.orm
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.deviceId, input.deviceId), eq(shifts.status, 'open')))
      .limit(1)

    if (existing) throw new Error('Shift sudah terbuka untuk perangkat ini')

    await tx.orm.insert(shifts).values({
      id: input.id,
      businessId: input.businessId,
      outletId: input.outletId,
      deviceId: input.deviceId,
      openedBy: input.userId,
      openedAt: now,
      openingFloat: input.openingFloat,
      status: 'open',
      note: input.note ?? null,
      version: 1,
    })

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: input.id,
      type: 'shift.open',
      payload: {
        shiftId: input.id,
        outletId: input.outletId,
        deviceId: input.deviceId,
        openedBy: input.userId,
        openingFloat: input.openingFloat,
        openedAt: now,
      },
      status: 'pending',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    })

    await writeAudit(tx.orm, {
      businessId: input.businessId,
      outletId: input.outletId,
      userId: input.userId,
      action: 'shift.open',
      entity: 'shift',
      entityId: input.id,
      detail: { openingFloat: input.openingFloat },
      now,
    })

    return {
      id: input.id,
      businessId: input.businessId,
      outletId: input.outletId,
      deviceId: input.deviceId,
      openedBy: input.userId,
      openedAt: now,
      openingFloat: input.openingFloat,
      status: 'open' as const,
      note: input.note ?? null,
    }
  })
}

export async function closeShift(
  database: Database,
  input: CloseShiftInput,
): Promise<ShiftCloseSummary> {
  assertAmount(input.countedCash, 'countedCash')
  if (input.countedCash < 0) throw new Error('Kas hasil hitung tidak boleh negatif')

  const now = input.now ?? Date.now()

  return database.transaction(async (tx) => {
    const [shift] = await tx.orm.select().from(shifts).where(eq(shifts.id, input.shiftId)).limit(1)

    if (!shift) throw new Error('Shift tidak ditemukan')
    if (shift.status !== 'open') throw new Error('Shift sudah ditutup')

    const [cashSalesRow] = await tx.orm
      .select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)` })
      .from(payments)
      .innerJoin(orders, eq(payments.orderId, orders.id))
      .where(
        and(
          eq(orders.shiftId, shift.id),
          eq(orders.status, 'completed'),
          eq(payments.method, 'cash'),
          eq(payments.status, 'paid'),
        ),
      )

    const [cashRefundRow] = await tx.orm
      .select({ total: sql<number>`coalesce(sum(${refunds.amount}), 0)` })
      .from(refunds)
      .where(and(eq(refunds.shiftId, shift.id), eq(refunds.method, 'cash')))

    const movements = await tx.orm
      .select({ type: cashMovements.type, amount: cashMovements.amount })
      .from(cashMovements)
      .where(eq(cashMovements.shiftId, shift.id))

    const movementTotals = movements.reduce(
      (totals, movement) => {
        if (movement.type === 'in') totals.cashIn += movement.amount
        else totals.cashOut += movement.amount
        return totals
      },
      { cashIn: 0, cashOut: 0 },
    )

    const expected = expectedCash({
      openingFloat: shift.openingFloat,
      cashSales: cashSalesRow?.total ?? 0,
      cashRefunds: cashRefundRow?.total ?? 0,
      cashIn: movementTotals.cashIn,
      cashOut: movementTotals.cashOut,
    })
    const summary = summarizeClose(expected, input.countedCash)

    await tx.orm
      .update(shifts)
      .set({
        status: 'closed',
        closedBy: input.userId,
        closedAt: now,
        countedCash: summary.countedCash,
        expectedCash: summary.expectedCash,
        difference: summary.difference,
        note: input.note ?? shift.note,
        version: shift.version + 1,
      })
      .where(eq(shifts.id, shift.id))

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: shift.businessId,
      mutationId: `close-${shift.id}`,
      type: 'shift.close',
      payload: {
        shiftId: shift.id,
        closedBy: input.userId,
        closedAt: now,
        expectedCash: summary.expectedCash,
        countedCash: summary.countedCash,
        difference: summary.difference,
      },
      status: 'pending',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    })

    await writeAudit(tx.orm, {
      businessId: shift.businessId,
      outletId: shift.outletId,
      userId: input.userId,
      action: 'shift.close',
      entity: 'shift',
      entityId: shift.id,
      detail: {
        expectedCash: summary.expectedCash,
        countedCash: summary.countedCash,
        difference: summary.difference,
      },
      now,
    })

    return {
      shiftId: shift.id,
      expectedCash: summary.expectedCash,
      countedCash: summary.countedCash,
      difference: summary.difference,
      status: summary.status,
    }
  })
}

export interface CashMovementInput {
  readonly id: string
  readonly shiftId: string
  readonly type: 'in' | 'out' | 'drop' | 'pickup'
  readonly amount: number
  readonly reason: string
  readonly userId: string
  readonly now?: number
}

export async function addCashMovement(database: Database, input: CashMovementInput): Promise<void> {
  assertAmount(input.amount, 'amount')
  if (input.amount <= 0) throw new Error('Nominal kas masuk/keluar harus lebih dari nol')

  const now = input.now ?? Date.now()

  await database.transaction(async (tx) => {
    const [shift] = await tx.orm
      .select({
        id: shifts.id,
        status: shifts.status,
        businessId: shifts.businessId,
        outletId: shifts.outletId,
      })
      .from(shifts)
      .where(eq(shifts.id, input.shiftId))
      .limit(1)

    if (!shift) throw new Error('Shift tidak ditemukan')
    if (shift.status !== 'open')
      throw new Error('Tidak bisa mencatat kas pada shift yang sudah ditutup')

    await tx.orm.insert(cashMovements).values({
      id: input.id,
      shiftId: input.shiftId,
      type: input.type,
      amount: input.amount,
      reason: input.reason,
      createdBy: input.userId,
      createdAt: now,
    })

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: shift.businessId,
      mutationId: input.id,
      type: 'shift.cash_movement',
      payload: {
        cashMovementId: input.id,
        shiftId: input.shiftId,
        type: input.type,
        amount: input.amount,
        reason: input.reason,
        createdBy: input.userId,
        createdAt: now,
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    })

    await writeAudit(tx.orm, {
      businessId: shift.businessId,
      outletId: shift.outletId,
      userId: input.userId,
      action: 'shift.cash_movement',
      entity: 'cash_movement',
      entityId: input.id,
      detail: { type: input.type, amount: input.amount, reason: input.reason },
      now,
    })
  })
}
