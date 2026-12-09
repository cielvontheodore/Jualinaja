import { roundHalfUp, uuidv7 } from '@jualinaja/core'
import { eq, sql } from 'drizzle-orm'
import type { Database } from '../database.ts'
import type { PaymentMethod } from '../schema.ts'
import {
  orderItems,
  orders,
  outbox,
  refundItems,
  refunds,
  shifts,
  stockLevels,
  stockMovements,
} from '../schema.ts'
import { writeAudit } from './audit.ts'

const EPSILON = 1e-6

export interface RefundItemInput {
  readonly orderItemId: string
  readonly qty: number
}

export interface RefundSaleInput {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly shiftId: string
  readonly userId: string
  readonly orderId: string
  readonly method: PaymentMethod
  readonly reason?: string | null
  readonly items: readonly RefundItemInput[]
  readonly now?: number
}

export interface RefundLineResult {
  readonly orderItemId: string
  readonly productId: string
  readonly qty: number
  readonly amount: number
}

export interface RefundSaleResult {
  readonly refundId: string
  readonly orderId: string
  readonly number: string
  readonly amount: number
  readonly fullyRefunded: boolean
  readonly items: readonly RefundLineResult[]
}

interface ExistingRefund {
  qty: number
  amount: number
}

function assertQty(qty: number): void {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error(`qty refund harus positif, diterima ${qty}`)
  }
}

/**
 * Refund parsial per item. Stok kembali lewat `stock_movements`, kas ikut
 * shift aktif, dan perubahan dicatat ke outbox sebagai `sale.refund`.
 */
export async function refundSale(
  database: Database,
  input: RefundSaleInput,
): Promise<RefundSaleResult> {
  if (input.items.length === 0) throw new Error('Refund harus punya minimal satu item')

  const seen = new Set<string>()
  for (const item of input.items) {
    assertQty(item.qty)
    if (seen.has(item.orderItemId)) {
      throw new Error('Item refund tidak boleh dobel')
    }
    seen.add(item.orderItemId)
  }

  const now = input.now ?? Date.now()
  const reason = input.reason?.trim() || null

  const result = await database.transaction(async (tx) => {
    const [shift] = await tx.orm
      .select({
        status: shifts.status,
        outletId: shifts.outletId,
        deviceId: shifts.deviceId,
      })
      .from(shifts)
      .where(eq(shifts.id, input.shiftId))
      .limit(1)

    if (!shift) throw new Error('Shift tidak ditemukan')
    if (shift.status !== 'open') throw new Error('Refund hanya bisa dilakukan saat shift terbuka')
    if (shift.outletId !== input.outletId) throw new Error('Shift bukan milik outlet ini')
    if (shift.deviceId !== input.deviceId) throw new Error('Shift bukan milik perangkat ini')

    const [order] = await tx.orm.select().from(orders).where(eq(orders.id, input.orderId)).limit(1)

    if (!order) throw new Error('Transaksi tidak ditemukan')
    if (order.businessId !== input.businessId || order.outletId !== input.outletId) {
      throw new Error('Transaksi bukan milik outlet ini')
    }
    if (order.status !== 'completed' && order.status !== 'paid') {
      throw new Error('Hanya transaksi selesai yang bisa direfund')
    }

    const items = await tx.orm
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        variantId: orderItems.variantId,
        qty: orderItems.qty,
        lineTotal: orderItems.lineTotal,
        unitCost: orderItems.unitCost,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))

    const existingRows = await tx.orm
      .select({
        orderItemId: refundItems.orderItemId,
        qty: refundItems.qty,
        amount: refundItems.amount,
      })
      .from(refundItems)
      .innerJoin(refunds, eq(refundItems.refundId, refunds.id))
      .where(eq(refunds.orderId, order.id))

    const existing = new Map<string, ExistingRefund>()
    for (const row of existingRows) {
      const current = existing.get(row.orderItemId) ?? { qty: 0, amount: 0 }
      existing.set(row.orderItemId, {
        qty: current.qty + row.qty,
        amount: current.amount + row.amount,
      })
    }

    const byId = new Map(items.map((item) => [item.id, item]))
    const lines: Array<{
      orderItemId: string
      productId: string
      variantId: string | null
      qty: number
      amount: number
      unitCost: number
    }> = []

    let lineAmountTotal = 0
    const qtyAfter = new Map<string, number>()

    for (const requested of input.items) {
      const item = byId.get(requested.orderItemId)
      if (!item) throw new Error('Item transaksi tidak ditemukan')
      if (!item.productId) throw new Error('Item transaksi tidak punya produk')

      const already = existing.get(item.id) ?? { qty: 0, amount: 0 }
      const remainingQty = item.qty - already.qty
      if (requested.qty > remainingQty + EPSILON) {
        throw new Error(`Qty refund melebihi sisa untuk item ${item.id}`)
      }

      const remainingAmount = Math.max(0, item.lineTotal - already.amount)
      const amount =
        remainingQty - requested.qty <= EPSILON
          ? remainingAmount
          : Math.min(remainingAmount, roundHalfUp((item.lineTotal * requested.qty) / item.qty))

      lineAmountTotal += amount
      qtyAfter.set(item.id, already.qty + requested.qty)
      lines.push({
        orderItemId: item.id,
        productId: item.productId,
        variantId: item.variantId,
        qty: requested.qty,
        amount,
        unitCost: item.unitCost,
      })
    }

    const fullyRefunded = items.every((item) => {
      const refunded = qtyAfter.get(item.id) ?? existing.get(item.id)?.qty ?? 0
      return item.qty - refunded <= EPSILON
    })

    const [refundedTotalRow] = await tx.orm
      .select({ total: sql<number>`coalesce(sum(${refunds.amount}), 0)` })
      .from(refunds)
      .where(eq(refunds.orderId, order.id))
    const refundedBefore = refundedTotalRow?.total ?? 0

    const amount = fullyRefunded ? order.total - refundedBefore : lineAmountTotal
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Nilai refund tidak valid')
    }

    await tx.orm.insert(refunds).values({
      id: input.id,
      businessId: input.businessId,
      outletId: input.outletId,
      orderId: order.id,
      shiftId: input.shiftId,
      deviceId: input.deviceId,
      userId: input.userId,
      method: input.method,
      amount,
      reason,
      createdAt: now,
    })

    const refundItemRows = lines.map((line) => ({
      id: uuidv7(now),
      refundId: input.id,
      orderItemId: line.orderItemId,
      qty: line.qty,
      amount: line.amount,
    }))

    await tx.orm.insert(refundItems).values(refundItemRows)

    for (const line of lines) {
      const variantKey = line.variantId ?? ''
      await tx.orm
        .insert(stockLevels)
        .values({
          id: uuidv7(now),
          outletId: order.outletId,
          productId: line.productId,
          variantId: line.variantId,
          variantKey,
          qty: line.qty,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
          set: {
            qty: sql`${stockLevels.qty} + ${line.qty}`,
            updatedAt: now,
          },
        })

      await tx.orm.insert(stockMovements).values({
        id: uuidv7(now),
        businessId: order.businessId,
        outletId: order.outletId,
        productId: line.productId,
        variantId: line.variantId,
        qtyDelta: line.qty,
        type: 'refund',
        referenceType: 'refund',
        referenceId: input.id,
        unitCost: line.unitCost,
        note: reason ?? 'Refund transaksi',
        createdBy: input.userId,
        createdAt: now,
      })
    }

    await writeAudit(tx.orm, {
      businessId: input.businessId,
      outletId: input.outletId,
      userId: input.userId,
      action: 'sale.refund',
      entity: 'refund',
      entityId: input.id,
      detail: { orderId: order.id, amount, method: input.method, reason },
      now,
    })

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `refund-${input.id}`,
      type: 'sale.refund',
      payload: {
        refund: {
          id: input.id,
          businessId: input.businessId,
          outletId: input.outletId,
          orderId: order.id,
          shiftId: input.shiftId,
          deviceId: input.deviceId,
          userId: input.userId,
          method: input.method,
          amount,
          reason,
          createdAt: now,
        },
        items: refundItemRows,
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    })

    return {
      refundId: input.id,
      orderId: order.id,
      number: order.number,
      amount,
      fullyRefunded,
      items: lines.map((line) => ({
        orderItemId: line.orderItemId,
        productId: line.productId,
        qty: line.qty,
        amount: line.amount,
      })),
    }
  })

  database.events.emit('orders.changed')
  database.events.emit('outbox.changed')

  return result
}
