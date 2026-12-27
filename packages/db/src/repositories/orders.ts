import { formatOrderNumber, normalizeTenders, summarizeTenders, uuidv7 } from '@jualinaja/core'
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm'
import type { Database } from '../database.ts'
import type { PaymentMethod, PaymentStatus } from '../schema.ts'
import {
  orderItems,
  orders,
  outbox,
  payments,
  refundItems,
  refunds,
  stockLevels,
  stockMovements,
} from '../schema.ts'
import { writeAudit } from './audit.ts'

export interface SaleItemInput {
  readonly id?: string
  readonly productId: string
  readonly variantId?: string | null
  readonly nameSnapshot: string
  readonly skuSnapshot?: string | null
  readonly qty: number
  readonly unitPrice: number
  readonly unitCost?: number
  readonly discountAmount?: number
  readonly taxRateBps?: number
  readonly taxAmount?: number
  readonly taxInclusive?: boolean
  readonly lineSubtotal: number
  readonly lineTotal: number
  readonly note?: string | null
}

export interface SalePaymentInput {
  readonly id?: string
  readonly method: PaymentMethod
  readonly amount: number
  readonly tendered?: number
  readonly provider?: string
  readonly providerRef?: string | null
  readonly status?: PaymentStatus
  readonly verificationStatus?: 'unverified' | 'verified' | 'rejected'
  readonly metadata?: Record<string, unknown> | null
}

export interface CreateSaleInput {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly shiftId?: string | null
  readonly cashierId: string
  readonly cashierName?: string
  readonly number: string
  readonly clientCreatedAt: number
  readonly note?: string | null
  readonly subtotal: number
  readonly itemDiscountTotal: number
  readonly orderDiscountTotal: number
  readonly taxTotal: number
  readonly serviceCharge: number
  readonly rounding: number
  readonly total: number
  readonly items: readonly SaleItemInput[]
  readonly payments: readonly SalePaymentInput[]
}

export interface CreateSaleResult {
  readonly orderId: string
  readonly changeDue: number
}

export interface VoidSaleInput {
  readonly orderId: string
  readonly userId: string
  readonly reason?: string
  readonly now?: number
}

export interface VoidSaleResult {
  readonly orderId: string
  readonly number: string
  readonly restoredItems: number
}

/**
 * Tulis penjualan lengkap dalam satu transaksi: order, item, payment,
 * pergerakan stok, saldo stok, dan outbox. Semua append-only.
 */
export async function createSale(
  database: Database,
  input: CreateSaleInput,
): Promise<CreateSaleResult> {
  if (input.items.length === 0) throw new Error('Penjualan harus punya minimal satu item')
  if (input.items.length > 200) throw new Error('Penjualan tidak boleh lebih dari 200 item')

  const tenders = input.payments.map((payment) => ({
    method: payment.method,
    amount: payment.amount,
    tendered: payment.tendered,
  }))
  const summary = summarizeTenders(input.total, tenders)
  if (!summary.valid) throw new Error(`Pembayaran tidak valid: ${summary.error}`)

  const normalized = normalizeTenders(input.total, tenders)
  const now = input.clientCreatedAt

  const orderRow = {
    id: input.id,
    businessId: input.businessId,
    outletId: input.outletId,
    deviceId: input.deviceId,
    shiftId: input.shiftId ?? null,
    cashierId: input.cashierId,
    cashierName: input.cashierName ?? null,
    customerId: null,
    number: input.number,
    status: 'completed' as const,
    subtotal: input.subtotal,
    itemDiscountTotal: input.itemDiscountTotal,
    orderDiscountTotal: input.orderDiscountTotal,
    taxTotal: input.taxTotal,
    serviceCharge: input.serviceCharge,
    rounding: input.rounding,
    total: input.total,
    paidTotal: input.total,
    changeDue: summary.change,
    note: input.note ?? null,
    clientCreatedAt: input.clientCreatedAt,
    serverCreatedAt: null,
    voidedAt: null,
    voidReason: null,
    version: 1,
  }

  const itemRows = input.items.map((item) => ({
    id: item.id ?? uuidv7(now),
    orderId: input.id,
    productId: item.productId,
    variantId: item.variantId ?? null,
    nameSnapshot: item.nameSnapshot,
    skuSnapshot: item.skuSnapshot ?? null,
    qty: item.qty,
    unitPrice: item.unitPrice,
    unitCost: item.unitCost ?? 0,
    discountAmount: item.discountAmount ?? 0,
    taxRateBps: item.taxRateBps ?? 0,
    taxAmount: item.taxAmount ?? 0,
    taxInclusive: item.taxInclusive ?? true,
    lineSubtotal: item.lineSubtotal,
    lineTotal: item.lineTotal,
    note: item.note ?? null,
  }))

  const paymentRows = input.payments.map((payment, index) => {
    const amount = normalized[index]?.amount ?? payment.amount
    const tendered = payment.tendered ?? amount
    const change = payment.method === 'cash' ? Math.max(0, tendered - amount) : 0
    return {
      id: payment.id ?? uuidv7(now),
      businessId: input.businessId,
      outletId: input.outletId,
      orderId: input.id,
      method: payment.method,
      provider: payment.provider ?? 'manual',
      providerRef: payment.providerRef ?? null,
      amount,
      tendered,
      change,
      status: payment.status ?? 'paid',
      verificationStatus: payment.verificationStatus ?? 'unverified',
      paidAt: now,
      expiresAt: null,
      metadata: payment.metadata ?? null,
      idempotencyKey: null,
      createdAt: now,
    }
  })

  await database.transaction(async (tx) => {
    await tx.orm.insert(orders).values(orderRow)

    await tx.orm.insert(orderItems).values(itemRows)

    await tx.orm.insert(payments).values(paymentRows)

    for (const item of itemRows) {
      const variantKey = item.variantId ?? ''
      await tx.orm
        .insert(stockLevels)
        .values({
          id: uuidv7(now),
          outletId: input.outletId,
          productId: item.productId,
          variantId: item.variantId,
          variantKey,
          qty: -item.qty,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
          set: {
            qty: sql`${stockLevels.qty} - ${item.qty}`,
            updatedAt: now,
          },
        })

      await tx.orm.insert(stockMovements).values({
        id: uuidv7(now),
        businessId: input.businessId,
        outletId: input.outletId,
        productId: item.productId,
        variantId: item.variantId,
        qtyDelta: -item.qty,
        type: 'sale',
        referenceType: 'order',
        referenceId: input.id,
        unitCost: item.unitCost,
        note: null,
        createdBy: input.cashierId,
        createdAt: now,
      })
    }

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: input.id,
      type: 'sale.create',
      payload: {
        order: orderRow,
        items: itemRows,
        payments: paymentRows.map((payment) => ({
          id: payment.id,
          method: payment.method,
          provider: payment.provider,
          providerRef: payment.providerRef,
          amount: payment.amount,
          tendered: payment.tendered,
          change: payment.change,
          status: payment.status,
          verificationStatus: payment.verificationStatus,
          metadata: payment.metadata,
          createdAt: payment.createdAt,
        })),
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    })
  })

  database.events.emit('orders.changed')
  database.events.emit('outbox.changed')

  return { orderId: input.id, changeDue: summary.change }
}

/**
 * Batalkan penjualan selesai: status menjadi voided, stok dikembalikan lewat
 * stock_movements, dan perubahan dicatat ke outbox. Tidak menghapus baris.
 */
export async function voidSale(database: Database, input: VoidSaleInput): Promise<VoidSaleResult> {
  const now = input.now ?? Date.now()

  const result = await database.transaction(async (tx) => {
    const [order] = await tx.orm.select().from(orders).where(eq(orders.id, input.orderId)).limit(1)

    if (!order) throw new Error('Transaksi tidak ditemukan')
    if (order.status !== 'completed' && order.status !== 'paid') {
      throw new Error('Hanya transaksi selesai yang bisa di-void')
    }

    const [refundRow] = await tx.orm
      .select({ count: sql<number>`count(*)` })
      .from(refunds)
      .where(eq(refunds.orderId, order.id))
    if ((refundRow?.count ?? 0) > 0) {
      throw new Error('Transaksi sudah pernah direfund; void tidak bisa dilakukan')
    }

    const items = await tx.orm
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        variantId: orderItems.variantId,
        qty: orderItems.qty,
        unitCost: orderItems.unitCost,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))

    for (const item of items) {
      if (!item.productId) throw new Error('Item transaksi tidak punya produk')
      const variantKey = item.variantId ?? ''
      await tx.orm
        .insert(stockLevels)
        .values([
          {
            id: uuidv7(now),
            outletId: order.outletId,
            productId: item.productId,
            ...(item.variantId ? { variantId: item.variantId } : {}),
            variantKey,
            qty: item.qty,
            updatedAt: now,
          },
        ])
        .onConflictDoUpdate({
          target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
          set: {
            qty: sql`${stockLevels.qty} + ${item.qty}`,
            updatedAt: now,
          },
        })

      await tx.orm.insert(stockMovements).values([
        {
          id: uuidv7(now),
          businessId: order.businessId,
          outletId: order.outletId,
          productId: item.productId,
          ...(item.variantId ? { variantId: item.variantId } : {}),
          qtyDelta: item.qty,
          type: 'refund',
          referenceType: 'order',
          referenceId: order.id,
          unitCost: item.unitCost ?? 0,
          note: input.reason?.trim() || 'Void transaksi',
          createdBy: input.userId,
          createdAt: now,
        },
      ])
    }

    await tx.orm
      .update(orders)
      .set({
        status: 'voided',
        voidedAt: now,
        voidReason: input.reason?.trim() || null,
        version: order.version + 1,
      })
      .where(eq(orders.id, order.id))

    await writeAudit(tx.orm, {
      businessId: order.businessId,
      outletId: order.outletId,
      userId: input.userId,
      action: 'sale.void',
      entity: 'order',
      entityId: order.id,
      detail: { number: order.number, reason: input.reason?.trim() || null },
      now,
    })

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: order.businessId,
      mutationId: `void-${order.id}`,
      type: 'sale.void',
      payload: {
        orderId: order.id,
        number: order.number,
        reason: input.reason?.trim() || null,
        voidedBy: input.userId,
        voidedAt: now,
        items: items.map((item) => ({
          orderItemId: item.id,
          productId: item.productId,
          variantId: item.variantId,
          qty: item.qty,
        })),
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    })

    return { orderId: order.id, number: order.number, restoredItems: items.length }
  })

  database.events.emit('orders.changed')
  database.events.emit('outbox.changed')

  return result
}

export interface RecentOrder {
  readonly id: string
  readonly number: string
  readonly status: string
  readonly total: number
  readonly paidTotal: number
  readonly clientCreatedAt: number
  readonly refundTotal: number
}

export async function listRecentOrders(
  database: Database,
  input: { readonly businessId: string; readonly outletId: string; readonly limit?: number },
): Promise<RecentOrder[]> {
  const rows = await database.orm
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      total: orders.total,
      paidTotal: orders.paidTotal,
      clientCreatedAt: orders.clientCreatedAt,
    })
    .from(orders)
    .where(and(eq(orders.businessId, input.businessId), eq(orders.outletId, input.outletId)))
    .orderBy(desc(orders.clientCreatedAt))
    .limit(input.limit ?? 20)

  if (rows.length === 0) return []

  const refundRows = await database.orm
    .select({ orderId: refunds.orderId, amount: refunds.amount })
    .from(refunds)
    .where(
      inArray(
        refunds.orderId,
        rows.map((row) => row.id),
      ),
    )

  const refundTotals = new Map<string, number>()
  for (const row of refundRows) {
    refundTotals.set(row.orderId, (refundTotals.get(row.orderId) ?? 0) + row.amount)
  }

  return rows.map((row) => ({ ...row, refundTotal: refundTotals.get(row.id) ?? 0 }))
}

export interface NextOrderNumberInput {
  readonly businessId: string
  readonly outletCode: string
  readonly deviceCode: string
  readonly date: Date
  readonly timeZone?: string
}

/**
 * Cari counter tertinggi untuk prefix outlet/device/hari, lalu +1.
 * Dipanggil sebelum transaksi; unique index tetap menjadi pengaman terakhir.
 */
export async function nextOrderNumber(
  database: Database,
  input: NextOrderNumberInput,
): Promise<string> {
  const sample = formatOrderNumber({
    outletCode: input.outletCode,
    deviceCode: input.deviceCode,
    date: input.date,
    timeZone: input.timeZone,
    counter: 1,
  })
  const prefix = sample.slice(0, sample.lastIndexOf('-') + 1)

  const rows = await database.orm
    .select({ number: orders.number })
    .from(orders)
    .where(and(eq(orders.businessId, input.businessId), like(orders.number, `${prefix}%`)))

  let highest = 0
  for (const row of rows) {
    const suffix = row.number.slice(prefix.length)
    if (!/^\d+$/.test(suffix)) continue
    highest = Math.max(highest, Number(suffix))
  }

  return formatOrderNumber({
    outletCode: input.outletCode,
    deviceCode: input.deviceCode,
    date: input.date,
    timeZone: input.timeZone,
    counter: highest + 1,
  })
}

export interface OrderDetailItem {
  readonly id: string
  readonly productId: string | null
  readonly variantId: string | null
  readonly name: string
  readonly sku: string | null
  readonly qty: number
  readonly unitPrice: number
  readonly discountAmount: number
  readonly lineSubtotal: number
  readonly lineTotal: number
  readonly note: string | null
  readonly refundedQty: number
  readonly refundedAmount: number
}

export interface OrderDetailRefund {
  readonly id: string
  readonly method: string
  readonly amount: number
  readonly reason: string | null
  readonly createdAt: number
}

export interface OrderDetailPayment {
  readonly id: string
  readonly method: string
  readonly amount: number
  readonly tendered: number
  readonly change: number
  readonly providerRef: string | null
}

export interface OrderDetail {
  readonly id: string
  readonly number: string
  readonly status: string
  readonly subtotal: number
  readonly itemDiscountTotal: number
  readonly orderDiscountTotal: number
  readonly taxTotal: number
  readonly serviceCharge: number
  readonly rounding: number
  readonly total: number
  readonly paidTotal: number
  readonly changeDue: number
  readonly note: string | null
  readonly clientCreatedAt: number
  readonly items: readonly OrderDetailItem[]
  readonly payments: readonly OrderDetailPayment[]
  readonly refunds: readonly OrderDetailRefund[]
  readonly refundTotal: number
}

export async function getOrderDetail(
  database: Database,
  orderId: string,
): Promise<OrderDetail | null> {
  const [order] = await database.orm
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      subtotal: orders.subtotal,
      itemDiscountTotal: orders.itemDiscountTotal,
      orderDiscountTotal: orders.orderDiscountTotal,
      taxTotal: orders.taxTotal,
      serviceCharge: orders.serviceCharge,
      rounding: orders.rounding,
      total: orders.total,
      paidTotal: orders.paidTotal,
      changeDue: orders.changeDue,
      note: orders.note,
      clientCreatedAt: orders.clientCreatedAt,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1)

  if (!order) return null

  const items = await database.orm
    .select({
      id: orderItems.id,
      productId: orderItems.productId,
      variantId: orderItems.variantId,
      name: orderItems.nameSnapshot,
      sku: orderItems.skuSnapshot,
      qty: orderItems.qty,
      unitPrice: orderItems.unitPrice,
      discountAmount: orderItems.discountAmount,
      lineSubtotal: orderItems.lineSubtotal,
      lineTotal: orderItems.lineTotal,
      note: orderItems.note,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))

  const paymentRows = await database.orm
    .select({
      id: payments.id,
      method: payments.method,
      amount: payments.amount,
      tendered: payments.tendered,
      change: payments.change,
      providerRef: payments.providerRef,
    })
    .from(payments)
    .where(eq(payments.orderId, orderId))

  const refundRows = await database.orm
    .select({
      id: refunds.id,
      method: refunds.method,
      amount: refunds.amount,
      reason: refunds.reason,
      createdAt: refunds.createdAt,
    })
    .from(refunds)
    .where(eq(refunds.orderId, orderId))

  const refundItemRows = await database.orm
    .select({
      orderItemId: refundItems.orderItemId,
      qty: refundItems.qty,
      amount: refundItems.amount,
    })
    .from(refundItems)
    .innerJoin(refunds, eq(refundItems.refundId, refunds.id))
    .where(eq(refunds.orderId, orderId))

  const refundedByItem = new Map<string, { qty: number; amount: number }>()
  for (const row of refundItemRows) {
    const current = refundedByItem.get(row.orderItemId) ?? { qty: 0, amount: 0 }
    refundedByItem.set(row.orderItemId, {
      qty: current.qty + row.qty,
      amount: current.amount + row.amount,
    })
  }

  return {
    ...order,
    items: items.map((item) => {
      const refunded = refundedByItem.get(item.id) ?? { qty: 0, amount: 0 }
      return { ...item, refundedQty: refunded.qty, refundedAmount: refunded.amount }
    }),
    payments: paymentRows,
    refunds: refundRows,
    refundTotal: refundRows.reduce((sum, refund) => sum + refund.amount, 0),
  }
}
