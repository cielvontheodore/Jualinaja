import { uuidv7 } from '@jualinaja/core'
import {
  type CashMovementPayload,
  type CatalogDeletePayload,
  type CatalogUpsertPayload,
  cashMovementPayloadSchema,
  catalogDeletePayloadSchema,
  catalogUpsertPayloadSchema,
  type OutletUpdatePayload,
  outletUpdatePayloadSchema,
  type SaleCreatePayload,
  type SaleRefundPayload,
  type SaleVoidPayload,
  type ShiftClosePayload,
  type ShiftOpenPayload,
  type StockAdjustPayload,
  saleCreatePayloadSchema,
  saleRefundPayloadSchema,
  saleVoidPayloadSchema,
  shiftClosePayloadSchema,
  shiftOpenPayloadSchema,
  stockAdjustPayloadSchema,
  type TaxUpdatePayload,
  taxUpdatePayloadSchema,
} from '@jualinaja/shared'
import { and, eq, sql } from 'drizzle-orm'
import type { ActiveDevice } from '../repositories/devices.ts'
import {
  cashMovements,
  memberships,
  orderItems,
  orders,
  outlets,
  payments,
  productPriceTiers,
  products,
  productVariants,
  refundItems,
  refunds,
  shifts,
  stockLevels,
  stockMovements,
  taxRates,
  users,
} from '../schema.ts'
import { appendChangeLog } from './change-log.ts'
import { SyncCommandError } from './errors.ts'
import type { ServerTx } from './types.ts'

export interface HandlerContext {
  readonly tx: ServerTx
  readonly device: ActiveDevice
  readonly now: number
  readonly commandId: string
}

function parse<T>(
  schema: {
    safeParse: (value: unknown) => {
      success: boolean
      data?: T
      error?: { issues: Array<{ message: string }> }
    }
  },
  value: unknown,
): T {
  const result = schema.safeParse(value)
  if (!result.success || result.data === undefined) {
    throw new SyncCommandError(
      'VALIDATION',
      result.error?.issues[0]?.message ?? 'Payload command tidak valid',
    )
  }
  return result.data
}

function assertBusiness(value: string, device: ActiveDevice): void {
  if (value !== device.businessId) {
    throw new SyncCommandError('FORBIDDEN', 'Data bukan milik bisnis device ini')
  }
}

function assertOutlet(value: string, device: ActiveDevice): void {
  if (value !== device.outletId) {
    throw new SyncCommandError('FORBIDDEN', 'Device tidak boleh mengubah outlet lain')
  }
}

async function upsertStock(
  tx: ServerTx,
  input: {
    outletId: string
    productId: string
    variantId: string | null
    qtyDelta: number
    now: number
  },
): Promise<void> {
  const variantKey = input.variantId ?? ''
  await tx
    .insert(stockLevels)
    .values({
      id: uuidv7(input.now),
      outletId: input.outletId,
      productId: input.productId,
      variantId: input.variantId,
      variantKey,
      qty: input.qtyDelta,
      updatedAt: input.now,
    })
    .onConflictDoUpdate({
      target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
      set: {
        qty: sql`${stockLevels.qty} + ${input.qtyDelta}`,
        updatedAt: input.now,
      },
    })
}

export async function handleCatalogUpsert(
  ctx: HandlerContext,
  payload: CatalogUpsertPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  assertBusiness(payload.product.businessId, device)

  const [existing] = await tx
    .select()
    .from(products)
    .where(eq(products.id, payload.product.id))
    .limit(1)

  if (existing) {
    if (payload.baseVersion !== existing.version) {
      throw new SyncCommandError('CONFLICT', 'Produk sudah berubah di server', {
        entity: 'product',
        server: existing,
        baseVersion: payload.baseVersion,
      })
    }
    if (payload.product.version !== existing.version + 1) {
      throw new SyncCommandError('VALIDATION', 'Versi produk baru tidak sesuai')
    }
  } else if (payload.baseVersion !== 0 || payload.product.version !== 1) {
    throw new SyncCommandError('VALIDATION', 'Produk baru harus baseVersion 0 dan version 1')
  }

  const values = {
    id: payload.product.id,
    businessId: payload.product.businessId,
    categoryId: payload.product.categoryId,
    taxRateId: payload.product.taxRateId ?? null,
    name: payload.product.name,
    sku: payload.product.sku,
    barcode: payload.product.barcode,
    unit: payload.product.unit,
    description: payload.product.description,
    sellPrice: payload.product.sellPrice,
    costPrice: payload.product.costPrice,
    trackStock: payload.product.trackStock,
    lowStockThreshold: payload.product.lowStockThreshold ?? 0,
    isActive: payload.product.isActive,
    version: payload.product.version,
    updatedAt: payload.product.updatedAt,
  }

  if (existing) {
    await tx.update(products).set(values).where(eq(products.id, existing.id))
  } else {
    await tx.insert(products).values({
      ...values,
      taxRateId: null,
      imageKey: null,
      sortOrder: 0,
      createdAt: payload.product.updatedAt,
    })
  }

  if (payload.variants && payload.variants.length > 0) {
    for (const variant of payload.variants) {
      const variantValues = {
        id: variant.id,
        productId: variant.productId,
        name: variant.name,
        sku: variant.sku,
        barcode: variant.barcode,
        sellPrice: variant.sellPrice,
        costPrice: variant.costPrice,
        isDefault: variant.isDefault,
        sortOrder: variant.sortOrder,
        version: variant.version,
        updatedAt: variant.updatedAt,
        deletedAt: variant.deletedAt,
      }
      const [existingVariant] = await tx
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(eq(productVariants.id, variant.id))
        .limit(1)
      if (existingVariant) {
        await tx
          .update(productVariants)
          .set(variantValues)
          .where(eq(productVariants.id, variant.id))
      } else {
        await tx.insert(productVariants).values({ ...variantValues, createdAt: variant.createdAt })
      }
    }
  }

  await tx.delete(productPriceTiers).where(eq(productPriceTiers.productId, payload.product.id))
  const tiers = payload.product.priceTiers ?? []
  if (tiers.length > 0) {
    await tx.insert(productPriceTiers).values(
      tiers.map((tier) => ({
        id: tier.id,
        productId: tier.productId,
        minQty: tier.minQty,
        totalPrice: tier.totalPrice,
        label: tier.label,
        version: tier.version,
        createdAt: tier.createdAt,
        updatedAt: tier.updatedAt,
        deletedAt: tier.deletedAt,
      })),
    )
  }

  const [saved] = await tx
    .select()
    .from(products)
    .where(eq(products.id, payload.product.id))
    .limit(1)
  const savedVariants = await tx
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, payload.product.id))
  const savedTiers = await tx
    .select()
    .from(productPriceTiers)
    .where(eq(productPriceTiers.productId, payload.product.id))

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: device.outletId,
    entity: 'product',
    rowId: payload.product.id,
    op: existing ? 'update' : 'insert',
    version: saved?.version ?? payload.product.version,
    payload: { product: saved, variants: savedVariants, priceTiers: savedTiers },
    deviceId: device.id,
    now,
  })

  return { productId: payload.product.id, version: saved?.version ?? payload.product.version }
}

export async function handleOutletUpdate(
  ctx: HandlerContext,
  payload: OutletUpdatePayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  assertBusiness(payload.outlet.businessId, device)

  const [existing] = await tx
    .select()
    .from(outlets)
    .where(eq(outlets.id, payload.outlet.id))
    .limit(1)
  if (!existing) throw new SyncCommandError('NOT_FOUND', 'Outlet tidak ditemukan')
  assertBusiness(existing.businessId, device)
  if (payload.baseVersion !== existing.version) {
    throw new SyncCommandError('CONFLICT', 'Outlet sudah berubah di server', {
      entity: 'outlet',
      server: existing,
      baseVersion: payload.baseVersion,
    })
  }
  if (payload.outlet.version !== existing.version + 1) {
    throw new SyncCommandError('VALIDATION', 'Versi outlet baru tidak sesuai')
  }

  const values = {
    name: payload.outlet.name,
    address: payload.outlet.address,
    phone: payload.outlet.phone,
    taxMode: payload.outlet.taxMode,
    serviceChargeBps: payload.outlet.serviceChargeBps,
    roundingTo: payload.outlet.roundingTo,
    receiptSettings: payload.outlet.receiptSettings,
    version: payload.outlet.version,
    updatedAt: payload.outlet.updatedAt,
  }
  await tx.update(outlets).set(values).where(eq(outlets.id, payload.outlet.id))

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: payload.outlet.id,
    entity: 'outlet',
    rowId: payload.outlet.id,
    op: 'update',
    version: payload.outlet.version,
    payload: { outlet: { ...existing, ...values } },
    deviceId: device.id,
    now,
  })

  return { outletId: payload.outlet.id, version: payload.outlet.version }
}

export async function handleTaxUpdate(
  ctx: HandlerContext,
  payload: TaxUpdatePayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  assertBusiness(payload.taxRate.businessId, device)

  const [existing] = await tx
    .select()
    .from(taxRates)
    .where(eq(taxRates.id, payload.taxRate.id))
    .limit(1)
  if (!existing) throw new SyncCommandError('NOT_FOUND', 'Tarif pajak tidak ditemukan')
  assertBusiness(existing.businessId, device)
  if (payload.baseVersion !== existing.version) {
    throw new SyncCommandError('CONFLICT', 'Tarif pajak sudah berubah di server', {
      entity: 'tax_rate',
      server: existing,
      baseVersion: payload.baseVersion,
    })
  }
  if (payload.taxRate.version !== existing.version + 1) {
    throw new SyncCommandError('VALIDATION', 'Versi pajak baru tidak sesuai')
  }

  const values = {
    name: payload.taxRate.name,
    rateBps: payload.taxRate.rateBps,
    isInclusive: payload.taxRate.isInclusive,
    isDefault: payload.taxRate.isDefault,
    version: payload.taxRate.version,
    updatedAt: payload.taxRate.updatedAt,
  }
  await tx.update(taxRates).set(values).where(eq(taxRates.id, payload.taxRate.id))

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: device.outletId,
    entity: 'tax_rate',
    rowId: payload.taxRate.id,
    op: 'update',
    version: payload.taxRate.version,
    payload: { taxRate: { ...existing, ...values } },
    deviceId: device.id,
    now,
  })

  return { taxRateId: payload.taxRate.id, version: payload.taxRate.version }
}

export async function handleCatalogDelete(
  ctx: HandlerContext,
  payload: CatalogDeletePayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const [existing] = await tx
    .select()
    .from(products)
    .where(eq(products.id, payload.productId))
    .limit(1)

  if (!existing) throw new SyncCommandError('NOT_FOUND', 'Produk tidak ditemukan')
  assertBusiness(existing.businessId, device)
  if (payload.baseVersion !== existing.version) {
    throw new SyncCommandError('CONFLICT', 'Produk sudah berubah di server', {
      entity: 'product',
      server: existing,
      baseVersion: payload.baseVersion,
    })
  }

  const version = existing.version + 1
  await tx
    .update(products)
    .set({ isActive: false, deletedAt: payload.deletedAt, version, updatedAt: payload.deletedAt })
    .where(eq(products.id, existing.id))

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: device.outletId,
    entity: 'product',
    rowId: existing.id,
    op: 'delete',
    version,
    payload: { productId: existing.id, deletedAt: payload.deletedAt, version },
    deviceId: device.id,
    now,
  })

  return { productId: existing.id, version }
}

export async function handleStockAdjust(
  ctx: HandlerContext,
  payload: StockAdjustPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  assertOutlet(payload.outletId, device)

  const [product] = await tx
    .select({ id: products.id, businessId: products.businessId })
    .from(products)
    .where(eq(products.id, payload.productId))
    .limit(1)
  if (!product) throw new SyncCommandError('NOT_FOUND', 'Produk tidak ditemukan')
  assertBusiness(product.businessId, device)

  await upsertStock(tx, {
    outletId: payload.outletId,
    productId: payload.productId,
    variantId: payload.variantId,
    qtyDelta: payload.qtyDelta,
    now,
  })

  await tx.insert(stockMovements).values({
    id: payload.stockMovementId,
    businessId: device.businessId,
    outletId: payload.outletId,
    productId: payload.productId,
    variantId: payload.variantId,
    qtyDelta: payload.qtyDelta,
    type: payload.type,
    referenceType: 'product',
    referenceId: payload.referenceId,
    unitCost: 0,
    note: payload.note,
    createdBy: payload.adjustedBy,
    createdAt: payload.adjustedAt,
  })

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: payload.outletId,
    entity: 'stock_movement',
    rowId: payload.stockMovementId,
    op: 'insert',
    payload: {
      id: payload.stockMovementId,
      outletId: payload.outletId,
      productId: payload.productId,
      variantId: payload.variantId,
      qtyDelta: payload.qtyDelta,
      type: payload.type,
      referenceId: payload.referenceId,
      note: payload.note,
      createdAt: payload.adjustedAt,
    },
    deviceId: device.id,
    now,
  })

  return { stockMovementId: payload.stockMovementId }
}

export async function handleShiftOpen(
  ctx: HandlerContext,
  payload: ShiftOpenPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  assertOutlet(payload.outletId, device)
  if (payload.deviceId !== device.id) {
    throw new SyncCommandError('FORBIDDEN', 'Shift bukan milik device ini')
  }

  const [existing] = await tx
    .select({ id: shifts.id })
    .from(shifts)
    .where(eq(shifts.id, payload.shiftId))
    .limit(1)
  if (existing) throw new SyncCommandError('CONFLICT', 'Shift sudah ada')

  await tx.insert(shifts).values({
    id: payload.shiftId,
    businessId: device.businessId,
    outletId: payload.outletId,
    deviceId: payload.deviceId,
    openedBy: payload.openedBy,
    openedAt: payload.openedAt,
    openingFloat: payload.openingFloat,
    status: 'open',
    note: payload.note ?? null,
    version: 1,
  })

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: payload.outletId,
    entity: 'shift',
    rowId: payload.shiftId,
    op: 'insert',
    version: 1,
    payload: { ...payload, status: 'open', version: 1 },
    deviceId: device.id,
    now,
  })

  return { shiftId: payload.shiftId }
}

export async function handleShiftClose(
  ctx: HandlerContext,
  payload: ShiftClosePayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const [shift] = await tx.select().from(shifts).where(eq(shifts.id, payload.shiftId)).limit(1)
  if (!shift) throw new SyncCommandError('NOT_FOUND', 'Shift tidak ditemukan')
  assertBusiness(shift.businessId, device)
  if (shift.status !== 'open') throw new SyncCommandError('STATE', 'Shift sudah ditutup')

  const version = shift.version + 1
  await tx
    .update(shifts)
    .set({
      status: 'closed',
      closedBy: payload.closedBy,
      closedAt: payload.closedAt,
      expectedCash: payload.expectedCash,
      countedCash: payload.countedCash,
      difference: payload.difference,
      version,
    })
    .where(eq(shifts.id, shift.id))

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: shift.outletId,
    entity: 'shift',
    rowId: shift.id,
    op: 'update',
    version,
    payload: {
      shiftId: shift.id,
      status: 'closed',
      closedBy: payload.closedBy,
      closedAt: payload.closedAt,
      expectedCash: payload.expectedCash,
      countedCash: payload.countedCash,
      difference: payload.difference,
      version,
    },
    deviceId: device.id,
    now,
  })

  return { shiftId: shift.id, version }
}

export async function handleCashMovement(
  ctx: HandlerContext,
  payload: CashMovementPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const [shift] = await tx.select().from(shifts).where(eq(shifts.id, payload.shiftId)).limit(1)
  if (!shift) throw new SyncCommandError('NOT_FOUND', 'Shift tidak ditemukan')
  assertBusiness(shift.businessId, device)

  await tx.insert(cashMovements).values({
    id: payload.cashMovementId,
    shiftId: payload.shiftId,
    type: payload.type,
    amount: payload.amount,
    reason: payload.reason,
    createdBy: payload.createdBy,
    createdAt: payload.createdAt,
  })

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: shift.outletId,
    entity: 'cash_movement',
    rowId: payload.cashMovementId,
    op: 'insert',
    payload: payload as unknown as Record<string, unknown>,
    deviceId: device.id,
    now,
  })

  return { cashMovementId: payload.cashMovementId }
}

function validateSaleTotals(payload: SaleCreatePayload): string[] {
  const issues: string[] = []
  const subtotal = payload.items.reduce((sum, item) => sum + item.lineSubtotal, 0)
  const itemDiscount = payload.items.reduce((sum, item) => sum + item.discountAmount, 0)
  const paymentTotal = payload.payments.reduce((sum, payment) => sum + payment.amount, 0)
  const tendered = payload.payments.reduce((sum, payment) => sum + payment.tendered, 0)

  if (subtotal !== payload.order.subtotal) issues.push('subtotal item tidak cocok')
  if (itemDiscount !== payload.order.itemDiscountTotal) issues.push('diskon item tidak cocok')
  if (paymentTotal !== payload.order.total) issues.push('pembayaran tidak sama dengan total')
  if (payload.order.paidTotal !== payload.order.total) issues.push('paidTotal tidak sama')
  if (tendered - payload.order.total !== payload.order.changeDue) {
    issues.push('kembalian tidak cocok')
  }
  return issues
}

export async function handleSaleCreate(
  ctx: HandlerContext,
  payload: SaleCreatePayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const order = payload.order
  assertBusiness(order.businessId, device)
  assertOutlet(order.outletId, device)
  if (order.deviceId !== device.id) {
    throw new SyncCommandError('FORBIDDEN', 'Order bukan milik device ini')
  }

  const [existing] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.id, order.id))
    .limit(1)
  if (existing) throw new SyncCommandError('CONFLICT', 'Order sudah ada')

  const [duplicateNumber] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.businessId, order.businessId), eq(orders.number, order.number)))
    .limit(1)
  if (duplicateNumber) {
    throw new SyncCommandError('DUPLICATE_NUMBER', 'Nomor order sudah dipakai', {
      number: order.number,
      orderId: duplicateNumber.id,
    })
  }

  const [cashier] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, order.cashierId))
    .limit(1)
  if (!cashier) {
    await tx.insert(users).values({
      id: order.cashierId,
      name: order.cashierName?.trim() || 'Kasir',
      email: null,
      phone: null,
      passwordHash: null,
      pinHash: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(memberships).values({
      id: uuidv7(now + 500),
      userId: order.cashierId,
      businessId: device.businessId,
      role: 'cashier',
      outletScope: 'all',
      createdAt: now,
      updatedAt: now,
    })
  }

  const issues = validateSaleTotals(payload)
  const needsReview = issues.length > 0
  const savedOrder = {
    ...order,
    serverCreatedAt: now,
    needsReview,
    needsReviewReason: needsReview ? issues.join('; ') : null,
  }

  await tx.insert(orders).values(savedOrder)

  await tx.insert(orderItems).values(payload.items.map((item) => ({ ...item, orderId: order.id })))
  await tx.insert(payments).values(
    payload.payments.map((payment) => ({
      ...payment,
      businessId: device.businessId,
      outletId: order.outletId,
      orderId: order.id,
      paidAt: payment.status === 'paid' ? payment.createdAt : null,
      expiresAt: null,
      idempotencyKey: null,
    })),
  )

  const movementRows: Array<typeof stockMovements.$inferInsert> = []
  for (const [index, item] of payload.items.entries()) {
    await upsertStock(tx, {
      outletId: order.outletId,
      productId: item.productId,
      variantId: item.variantId,
      qtyDelta: -item.qty,
      now,
    })
    const movement = {
      id: uuidv7(now + index),
      businessId: device.businessId,
      outletId: order.outletId,
      productId: item.productId,
      variantId: item.variantId,
      qtyDelta: -item.qty,
      type: 'sale' as const,
      referenceType: 'order',
      referenceId: order.id,
      unitCost: item.unitCost,
      note: null,
      createdBy: order.cashierId,
      createdAt: now,
    }
    movementRows.push(movement)
    await tx.insert(stockMovements).values(movement)
  }

  await appendChangeLog(tx, {
    businessId: device.businessId,
    outletId: order.outletId,
    entity: 'order',
    rowId: order.id,
    op: 'insert',
    version: order.version,
    payload: {
      order: savedOrder,
      items: payload.items,
      payments: payload.payments,
      stockMovements: movementRows,
    },
    deviceId: device.id,
    now,
  })

  return { orderId: order.id, needsReview, issues }
}

export async function handleSaleVoid(
  ctx: HandlerContext,
  payload: SaleVoidPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const [order] = await tx.select().from(orders).where(eq(orders.id, payload.orderId)).limit(1)
  if (!order) throw new SyncCommandError('NOT_FOUND', 'Order tidak ditemukan')
  assertBusiness(order.businessId, device)
  if (order.status !== 'completed' && order.status !== 'paid') {
    throw new SyncCommandError('STATE', 'Order tidak bisa di-void')
  }

  const [refund] = await tx
    .select({ id: refunds.id })
    .from(refunds)
    .where(eq(refunds.orderId, order.id))
    .limit(1)
  if (refund) throw new SyncCommandError('STATE', 'Order sudah pernah direfund')

  const version = order.version + 1
  await tx
    .update(orders)
    .set({
      status: 'voided',
      voidedAt: payload.voidedAt,
      voidReason: payload.reason,
      version,
    })
    .where(eq(orders.id, order.id))

  const movementRows: Array<typeof stockMovements.$inferInsert> = []
  for (const [index, item] of payload.items.entries()) {
    await upsertStock(tx, {
      outletId: order.outletId,
      productId: item.productId,
      variantId: item.variantId,
      qtyDelta: item.qty,
      now,
    })
    const movement = {
      id: uuidv7(now + index),
      businessId: order.businessId,
      outletId: order.outletId,
      productId: item.productId,
      variantId: item.variantId,
      qtyDelta: item.qty,
      type: 'refund' as const,
      referenceType: 'order',
      referenceId: order.id,
      unitCost: 0,
      note: payload.reason ?? 'Void transaksi',
      createdBy: payload.voidedBy,
      createdAt: payload.voidedAt,
    }
    movementRows.push(movement)
    await tx.insert(stockMovements).values(movement)
  }

  await appendChangeLog(tx, {
    businessId: order.businessId,
    outletId: order.outletId,
    entity: 'order',
    rowId: order.id,
    op: 'update',
    version,
    payload: {
      order: {
        ...order,
        status: 'voided',
        voidedAt: payload.voidedAt,
        voidReason: payload.reason,
        version,
      },
      stockMovements: movementRows,
    },
    deviceId: device.id,
    now,
  })

  return { orderId: order.id, version }
}

export async function handleSaleRefund(
  ctx: HandlerContext,
  payload: SaleRefundPayload,
): Promise<Record<string, unknown>> {
  const { tx, device, now } = ctx
  const refund = payload.refund
  assertBusiness(refund.businessId, device)

  const [order] = await tx.select().from(orders).where(eq(orders.id, refund.orderId)).limit(1)
  if (!order) throw new SyncCommandError('NOT_FOUND', 'Order tidak ditemukan')
  assertBusiness(order.businessId, device)

  await tx.insert(refunds).values({
    id: refund.id,
    businessId: refund.businessId,
    outletId: refund.outletId,
    orderId: refund.orderId,
    shiftId: refund.shiftId,
    deviceId: refund.deviceId,
    userId: refund.userId,
    method: refund.method,
    amount: refund.amount,
    reason: refund.reason,
    createdAt: refund.createdAt,
  })
  await tx.insert(refundItems).values(
    payload.items.map((item) => ({
      id: item.id,
      refundId: refund.id,
      orderItemId: item.orderItemId,
      qty: item.qty,
      amount: item.amount,
    })),
  )

  const movementRows: Array<typeof stockMovements.$inferInsert> = []
  for (const [index, item] of payload.items.entries()) {
    const [orderItem] = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.id, item.orderItemId))
      .limit(1)
    if (!orderItem?.productId) {
      throw new SyncCommandError('NOT_FOUND', 'Item order tidak ditemukan')
    }

    await upsertStock(tx, {
      outletId: refund.outletId,
      productId: orderItem.productId,
      variantId: orderItem.variantId,
      qtyDelta: item.qty,
      now,
    })
    const movement = {
      id: uuidv7(now + index),
      businessId: refund.businessId,
      outletId: refund.outletId,
      productId: orderItem.productId,
      variantId: orderItem.variantId,
      qtyDelta: item.qty,
      type: 'refund' as const,
      referenceType: 'refund',
      referenceId: refund.id,
      unitCost: orderItem.unitCost,
      note: refund.reason ?? 'Refund transaksi',
      createdBy: refund.userId,
      createdAt: refund.createdAt,
    }
    movementRows.push(movement)
    await tx.insert(stockMovements).values(movement)
  }

  await appendChangeLog(tx, {
    businessId: refund.businessId,
    outletId: refund.outletId,
    entity: 'refund',
    rowId: refund.id,
    op: 'insert',
    payload: { refund, items: payload.items, stockMovements: movementRows },
    deviceId: device.id,
    now,
  })

  return { refundId: refund.id }
}

export async function applyCommand(
  ctx: HandlerContext,
  type: string,
  payload: unknown,
): Promise<Record<string, unknown>> {
  switch (type) {
    case 'catalog.upsert':
      return handleCatalogUpsert(ctx, parse(catalogUpsertPayloadSchema, payload))
    case 'outlet.update':
      return handleOutletUpdate(ctx, parse(outletUpdatePayloadSchema, payload))
    case 'tax.update':
      return handleTaxUpdate(ctx, parse(taxUpdatePayloadSchema, payload))
    case 'catalog.delete':
      return handleCatalogDelete(ctx, parse(catalogDeletePayloadSchema, payload))
    case 'stock.adjust':
      return handleStockAdjust(ctx, parse(stockAdjustPayloadSchema, payload))
    case 'shift.open':
      return handleShiftOpen(ctx, parse(shiftOpenPayloadSchema, payload))
    case 'shift.close':
      return handleShiftClose(ctx, parse(shiftClosePayloadSchema, payload))
    case 'shift.cash_movement':
      return handleCashMovement(ctx, parse(cashMovementPayloadSchema, payload))
    case 'sale.create':
      return handleSaleCreate(ctx, parse(saleCreatePayloadSchema, payload))
    case 'sale.void':
      return handleSaleVoid(ctx, parse(saleVoidPayloadSchema, payload))
    case 'sale.refund':
      return handleSaleRefund(ctx, parse(saleRefundPayloadSchema, payload))
    default:
      throw new SyncCommandError('UNSUPPORTED', `Command ${type} belum didukung`)
  }
}
