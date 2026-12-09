import {
  cashMovementChangeSchema,
  orderChangeSchema,
  outletChangeSchema,
  type ProductPayload,
  type ProductVariantPayload,
  productPayloadSchema,
  productVariantPayloadSchema,
  refundChangeSchema,
  shiftChangeSchema,
  stockMovementChangeSchema,
  taxChangeSchema,
} from '@jualinaja/shared'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Database } from '../database.ts'
import type { Orm } from '../orm.ts'
import {
  businesses,
  cashMovements,
  categories,
  orderItems,
  orders,
  outlets,
  payments,
  productPriceTiers,
  products,
  productVariants,
  refundItems,
  refunds,
  settings,
  shifts,
  stockLevels,
  stockMovements,
  syncConflicts,
  taxRates,
  users,
} from '../schema.ts'

export interface SyncChangeInput {
  readonly businessId: string
  readonly entity: string
  readonly rowId: string
  readonly op: string
  readonly version?: number | null
  readonly payload: unknown
}

const productChangeSchema = z.object({
  product: productPayloadSchema,
  variants: z.array(productVariantPayloadSchema).default([]),
})

const productDeleteChangeSchema = z.object({
  productId: z.string().min(1),
  deletedAt: z.number().int(),
  version: z.number().int().positive(),
})

function variantKey(variantId: string | null): string {
  return variantId ?? ''
}

async function upsertProduct(
  orm: Orm,
  product: ProductPayload,
  variants: readonly ProductVariantPayload[],
  _now: number,
): Promise<void> {
  const values = {
    id: product.id,
    businessId: product.businessId,
    categoryId: product.categoryId,
    taxRateId: product.taxRateId ?? null,
    name: product.name,
    sku: product.sku,
    barcode: product.barcode,
    unit: product.unit,
    description: product.description,
    imageKey: null,
    sellPrice: product.sellPrice,
    costPrice: product.costPrice,
    trackStock: product.trackStock,
    lowStockThreshold: product.lowStockThreshold ?? 0,
    isActive: product.isActive,
    sortOrder: 0,
    version: product.version,
    createdAt: product.updatedAt,
    updatedAt: product.updatedAt,
    deletedAt: null,
  }

  await orm
    .insert(products)
    .values(values)
    .onConflictDoUpdate({
      target: products.id,
      set: {
        categoryId: values.categoryId,
        taxRateId: values.taxRateId,
        name: values.name,
        sku: values.sku,
        barcode: values.barcode,
        unit: values.unit,
        description: values.description,
        sellPrice: values.sellPrice,
        costPrice: values.costPrice,
        trackStock: values.trackStock,
        lowStockThreshold: values.lowStockThreshold,
        isActive: values.isActive,
        version: values.version,
        updatedAt: values.updatedAt,
        deletedAt: null,
      },
    })

  for (const variant of variants) {
    await orm
      .insert(productVariants)
      .values({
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
        createdAt: variant.createdAt,
        updatedAt: variant.updatedAt,
        deletedAt: variant.deletedAt,
      })
      .onConflictDoUpdate({
        target: productVariants.id,
        set: {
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
        },
      })
  }

  await orm.delete(productPriceTiers).where(eq(productPriceTiers.productId, product.id))
  const tiers = product.priceTiers ?? []
  if (tiers.length > 0) {
    await orm.insert(productPriceTiers).values(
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
}

async function applyStockMovement(
  orm: Orm,
  businessId: string,
  movement: z.infer<typeof stockMovementChangeSchema>,
): Promise<void> {
  const [existing] = await orm
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(eq(stockMovements.id, movement.id))
    .limit(1)
  if (existing) return

  await orm.insert(stockMovements).values({
    id: movement.id,
    businessId,
    outletId: movement.outletId,
    productId: movement.productId,
    variantId: movement.variantId,
    qtyDelta: movement.qtyDelta,
    type: movement.type,
    referenceType: null,
    referenceId: movement.referenceId ?? null,
    unitCost: 0,
    note: movement.note ?? null,
    createdBy: null,
    createdAt: movement.createdAt,
  })

  const key = variantKey(movement.variantId)
  await orm
    .insert(stockLevels)
    .values({
      id: `sync-${movement.id}`,
      outletId: movement.outletId,
      productId: movement.productId,
      variantId: movement.variantId,
      variantKey: key,
      qty: movement.qtyDelta,
      updatedAt: movement.createdAt,
    })
    .onConflictDoUpdate({
      target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
      set: {
        qty: sql`${stockLevels.qty} + ${movement.qtyDelta}`,
        updatedAt: movement.createdAt,
      },
    })
}

async function applyOutlet(orm: Orm, change: SyncChangeInput): Promise<void> {
  const parsed = outletChangeSchema.parse(change.payload)
  const outlet = parsed.outlet
  await orm
    .update(outlets)
    .set({
      name: outlet.name,
      address: outlet.address,
      phone: outlet.phone,
      taxMode: outlet.taxMode,
      serviceChargeBps: outlet.serviceChargeBps,
      roundingTo: outlet.roundingTo,
      receiptSettings: outlet.receiptSettings,
      version: outlet.version,
      updatedAt: outlet.updatedAt,
    })
    .where(eq(outlets.id, outlet.id))
}

async function applyOrder(orm: Orm, change: SyncChangeInput): Promise<void> {
  const parsed = orderChangeSchema.parse(change.payload)
  const order = parsed.order

  const values = {
    id: order.id,
    businessId: order.businessId,
    outletId: order.outletId,
    deviceId: order.deviceId,
    shiftId: order.shiftId,
    cashierId: order.cashierId,
    customerId: order.customerId ?? null,
    number: order.number,
    status: order.status,
    subtotal: order.subtotal,
    itemDiscountTotal: order.itemDiscountTotal,
    orderDiscountTotal: order.orderDiscountTotal,
    taxTotal: order.taxTotal,
    serviceCharge: order.serviceCharge,
    rounding: order.rounding,
    total: order.total,
    paidTotal: order.paidTotal,
    changeDue: order.changeDue,
    note: order.note,
    clientCreatedAt: order.clientCreatedAt,
    serverCreatedAt: order.serverCreatedAt ?? null,
    voidedAt: order.voidedAt ?? null,
    voidReason: order.voidReason ?? null,
    needsReview: order.needsReview ?? false,
    needsReviewReason: order.needsReviewReason ?? null,
    version: order.version,
  }

  await orm
    .insert(orders)
    .values(values)
    .onConflictDoUpdate({
      target: orders.id,
      set: {
        status: values.status,
        subtotal: values.subtotal,
        itemDiscountTotal: values.itemDiscountTotal,
        orderDiscountTotal: values.orderDiscountTotal,
        taxTotal: values.taxTotal,
        serviceCharge: values.serviceCharge,
        rounding: values.rounding,
        total: values.total,
        paidTotal: values.paidTotal,
        changeDue: values.changeDue,
        note: values.note,
        serverCreatedAt: values.serverCreatedAt,
        voidedAt: values.voidedAt,
        voidReason: values.voidReason,
        needsReview: values.needsReview,
        needsReviewReason: values.needsReviewReason,
        version: values.version,
      },
    })

  if (parsed.items) {
    await orm
      .insert(orderItems)
      .values(parsed.items.map((item) => ({ ...item, orderId: order.id })))
      .onConflictDoNothing()
  }

  if (parsed.payments) {
    await orm
      .insert(payments)
      .values(
        parsed.payments.map((payment) => ({
          ...payment,
          businessId: order.businessId,
          outletId: order.outletId,
          orderId: order.id,
          paidAt: payment.status === 'paid' ? payment.createdAt : null,
          expiresAt: null,
          idempotencyKey: null,
        })),
      )
      .onConflictDoNothing()
  }

  for (const movement of parsed.stockMovements ?? []) {
    await applyStockMovement(orm, change.businessId, movement)
  }
}

async function applyRefund(orm: Orm, change: SyncChangeInput): Promise<void> {
  const parsed = refundChangeSchema.parse(change.payload)
  const refund = parsed.refund

  await orm
    .insert(refunds)
    .values({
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
    .onConflictDoNothing()

  await orm
    .insert(refundItems)
    .values(
      parsed.items.map((item) => ({
        id: item.id,
        refundId: refund.id,
        orderItemId: item.orderItemId,
        qty: item.qty,
        amount: item.amount,
      })),
    )
    .onConflictDoNothing()

  for (const movement of parsed.stockMovements ?? []) {
    await applyStockMovement(orm, change.businessId, movement)
  }
}

async function applyTaxRate(orm: Orm, change: SyncChangeInput): Promise<void> {
  const parsed = taxChangeSchema.parse(change.payload)
  const taxRate = parsed.taxRate
  await orm
    .update(taxRates)
    .set({
      name: taxRate.name,
      rateBps: taxRate.rateBps,
      isInclusive: taxRate.isInclusive,
      isDefault: taxRate.isDefault,
      version: taxRate.version,
      updatedAt: taxRate.updatedAt,
    })
    .where(eq(taxRates.id, taxRate.id))
}

async function applyShift(orm: Orm, change: SyncChangeInput): Promise<void> {
  const payload = shiftChangeSchema.parse(change.payload)
  const [existing] = await orm
    .select({ id: shifts.id })
    .from(shifts)
    .where(eq(shifts.id, payload.shiftId))
    .limit(1)

  if (!existing) {
    if (
      !payload.outletId ||
      !payload.deviceId ||
      !payload.openedBy ||
      payload.openingFloat === undefined ||
      payload.openedAt === undefined
    ) {
      return
    }
    await orm.insert(shifts).values({
      id: payload.shiftId,
      businessId: change.businessId,
      outletId: payload.outletId,
      deviceId: payload.deviceId,
      openedBy: payload.openedBy,
      openedAt: payload.openedAt,
      openingFloat: payload.openingFloat,
      closedBy: payload.closedBy ?? null,
      closedAt: payload.closedAt ?? null,
      countedCash: payload.countedCash ?? null,
      expectedCash: payload.expectedCash ?? null,
      difference: payload.difference ?? null,
      status: payload.status,
      note: payload.note ?? null,
      version: payload.version,
    })
    return
  }

  await orm
    .update(shifts)
    .set({
      status: payload.status,
      closedBy: payload.closedBy ?? null,
      closedAt: payload.closedAt ?? null,
      countedCash: payload.countedCash ?? null,
      expectedCash: payload.expectedCash ?? null,
      difference: payload.difference ?? null,
      version: payload.version,
    })
    .where(eq(shifts.id, payload.shiftId))
}

async function applyCashMovement(orm: Orm, change: SyncChangeInput): Promise<void> {
  const payload = cashMovementChangeSchema.parse(change.payload)
  await orm
    .insert(cashMovements)
    .values({
      id: payload.cashMovementId,
      shiftId: payload.shiftId,
      type: payload.type,
      amount: payload.amount,
      reason: payload.reason,
      createdBy: payload.createdBy,
      createdAt: payload.createdAt,
    })
    .onConflictDoNothing()
}

export async function applySyncChange(database: Database, change: SyncChangeInput): Promise<void> {
  await database.transaction(async (tx) => {
    const orm = tx.orm
    const now = Date.now()

    switch (change.entity) {
      case 'product': {
        if (change.op === 'delete') {
          const payload = productDeleteChangeSchema.parse(change.payload)
          await orm
            .update(products)
            .set({
              isActive: false,
              deletedAt: payload.deletedAt,
              version: payload.version,
              updatedAt: payload.deletedAt,
            })
            .where(eq(products.id, change.rowId))
          return
        }
        const payload = productChangeSchema.parse(change.payload)
        await upsertProduct(orm, payload.product, payload.variants, now)
        return
      }
      case 'outlet':
        await applyOutlet(orm, change)
        return
      case 'tax_rate':
        await applyTaxRate(orm, change)
        return
      case 'stock_movement': {
        const movement = stockMovementChangeSchema.parse(change.payload)
        await applyStockMovement(orm, change.businessId, movement)
        return
      }
      case 'order':
        await applyOrder(orm, change)
        return
      case 'refund':
        await applyRefund(orm, change)
        return
      case 'shift':
        await applyShift(orm, change)
        return
      case 'cash_movement':
        await applyCashMovement(orm, change)
        return
      default:
        return
    }
  })
}

export interface BootstrapPayload {
  readonly business: {
    readonly id: string
    readonly name: string
    readonly currency: string
    readonly timezone: string
  } | null
  readonly outlets: ReadonlyArray<{
    readonly id: string
    readonly code: string
    readonly name: string
    readonly address: string | null
    readonly taxMode: 'inclusive' | 'exclusive'
    readonly serviceChargeBps: number
    readonly roundingTo: number
    readonly receiptSettings: Record<string, unknown> | null
    readonly version: number
    readonly isActive: boolean
  }>
  readonly users: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly status: 'active' | 'disabled'
  }>
  readonly categories: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly sortOrder: number
  }>
  readonly products: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly sku: string | null
    readonly barcode: string | null
    readonly unit: string
    readonly price: number
    readonly costPrice: number
    readonly stock: number
    readonly trackStock: boolean
    readonly lowStockThreshold: number
    readonly taxRateId: string | null
    readonly categoryId: string | null
    readonly version: number
    readonly variants: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly sku: string | null
      readonly barcode: string | null
      readonly price: number
      readonly costPrice: number
      readonly stock: number
      readonly isDefault: boolean
    }>
    readonly priceTiers: ReadonlyArray<{
      readonly id: string
      readonly minQty: number
      readonly totalPrice: number
      readonly label: string | null
    }>
  }>
  readonly stockLevels: ReadonlyArray<{
    readonly productId: string
    readonly variantId: string | null
    readonly qty: number
  }>
  readonly settings: ReadonlyArray<{
    readonly scope: 'business' | 'outlet' | 'device'
    readonly scopeId: string
    readonly key: string
    readonly value: unknown
    readonly updatedAt: number
  }>
  readonly taxRates: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly rateBps: number
    readonly isInclusive: boolean
    readonly isDefault: boolean
    readonly version: number
  }>
}

export async function applyBootstrap(
  database: Database,
  payload: BootstrapPayload,
  outletId: string,
  now = Date.now(),
): Promise<void> {
  await database.transaction(async (tx) => {
    const orm = tx.orm
    const business = payload.business

    if (business) {
      await orm
        .insert(businesses)
        .values({
          id: business.id,
          name: business.name,
          currency: business.currency,
          timezone: business.timezone,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: businesses.id,
          set: {
            name: business.name,
            currency: business.currency,
            timezone: business.timezone,
            updatedAt: now,
          },
        })
    }

    for (const outlet of payload.outlets) {
      await orm
        .insert(outlets)
        .values({
          id: outlet.id,
          businessId: business?.id ?? '',
          code: outlet.code,
          name: outlet.name,
          address: outlet.address,
          phone: null,
          taxMode: outlet.taxMode,
          serviceChargeBps: outlet.serviceChargeBps,
          roundingTo: outlet.roundingTo,
          receiptSettings: outlet.receiptSettings,
          isActive: outlet.isActive,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: outlets.id,
          set: {
            name: outlet.name,
            address: outlet.address,
            taxMode: outlet.taxMode,
            serviceChargeBps: outlet.serviceChargeBps,
            roundingTo: outlet.roundingTo,
            receiptSettings: outlet.receiptSettings,
            version: outlet.version,
            isActive: outlet.isActive,
            updatedAt: now,
          },
        })
    }

    for (const user of payload.users) {
      await orm
        .insert(users)
        .values({
          id: user.id,
          name: user.name,
          email: null,
          phone: null,
          passwordHash: null,
          pinHash: null,
          status: user.status,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: users.id,
          set: { name: user.name, status: user.status, updatedAt: now },
        })
    }

    for (const taxRate of payload.taxRates) {
      await orm
        .insert(taxRates)
        .values({
          id: taxRate.id,
          businessId: business?.id ?? '',
          name: taxRate.name,
          rateBps: taxRate.rateBps,
          isInclusive: taxRate.isInclusive,
          isDefault: taxRate.isDefault,
          version: taxRate.version,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: taxRates.id,
          set: {
            name: taxRate.name,
            rateBps: taxRate.rateBps,
            isInclusive: taxRate.isInclusive,
            isDefault: taxRate.isDefault,
            version: taxRate.version,
            updatedAt: now,
          },
        })
    }

    for (const category of payload.categories) {
      await orm
        .insert(categories)
        .values({
          id: category.id,
          businessId: business?.id ?? '',
          name: category.name,
          sortOrder: category.sortOrder,
          parentId: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: categories.id,
          set: { name: category.name, sortOrder: category.sortOrder, updatedAt: now },
        })
    }

    for (const product of payload.products) {
      await upsertProduct(
        orm,
        {
          id: product.id,
          businessId: business?.id ?? '',
          categoryId: product.categoryId,
          taxRateId: product.taxRateId,
          name: product.name,
          sku: product.sku,
          barcode: product.barcode,
          unit: product.unit,
          description: null,
          sellPrice: product.price,
          costPrice: product.costPrice,
          trackStock: product.trackStock,
          lowStockThreshold: product.lowStockThreshold,
          isActive: true,
          version: product.version,
          updatedAt: now,
          priceTiers: product.priceTiers.map((tier) => ({
            id: tier.id,
            productId: product.id,
            minQty: tier.minQty,
            totalPrice: tier.totalPrice,
            label: tier.label,
            version: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          })),
        },
        product.variants.map((variant) => ({
          id: variant.id,
          productId: product.id,
          name: variant.name,
          sku: variant.sku,
          barcode: variant.barcode,
          sellPrice: variant.price,
          costPrice: variant.costPrice,
          isDefault: variant.isDefault,
          sortOrder: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })),
        now,
      )
    }

    for (const level of payload.stockLevels) {
      await orm
        .insert(stockLevels)
        .values({
          id: `bootstrap-${level.productId}-${variantKey(level.variantId)}`,
          outletId,
          productId: level.productId,
          variantId: level.variantId,
          variantKey: variantKey(level.variantId),
          qty: level.qty,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
          set: { qty: level.qty, updatedAt: now },
        })
    }

    for (const setting of payload.settings) {
      await orm
        .insert(settings)
        .values({
          scope: setting.scope,
          scopeId: setting.scopeId,
          key: setting.key,
          value: setting.value,
          updatedAt: setting.updatedAt,
        })
        .onConflictDoUpdate({
          target: [settings.scope, settings.scopeId, settings.key],
          set: { value: setting.value, updatedAt: setting.updatedAt },
        })
    }
  })
}

export interface StoredConflict {
  readonly id: string
  readonly mutationId: string
  readonly entity: string
  readonly rowId: string | null
  readonly code: string
  readonly message: string | null
  readonly local: unknown
  readonly remote: unknown
  readonly createdAt: number
}

export async function storeSyncConflict(
  database: Database,
  input: {
    readonly id: string
    readonly mutationId: string
    readonly entity: string
    readonly rowId?: string | null
    readonly code: string
    readonly message?: string | null
    readonly local?: unknown
    readonly remote?: unknown
    readonly now?: number
  },
): Promise<void> {
  await database.orm
    .insert(syncConflicts)
    .values({
      id: input.id,
      mutationId: input.mutationId,
      entity: input.entity,
      rowId: input.rowId ?? null,
      code: input.code,
      message: input.message ?? null,
      local: input.local ?? null,
      remote: input.remote ?? null,
      createdAt: input.now ?? Date.now(),
    })
    .onConflictDoNothing()
}

export async function listSyncConflicts(database: Database): Promise<StoredConflict[]> {
  return database.orm.select().from(syncConflicts).orderBy(syncConflicts.createdAt)
}

export async function getSyncConflict(
  database: Database,
  id: string,
): Promise<StoredConflict | null> {
  const [row] = await database.orm
    .select()
    .from(syncConflicts)
    .where(eq(syncConflicts.id, id))
    .limit(1)
  return row ?? null
}

export async function deleteSyncConflict(database: Database, id: string): Promise<void> {
  await database.orm.delete(syncConflicts).where(eq(syncConflicts.id, id))
}

export async function clearSyncConflicts(database: Database): Promise<void> {
  await database.orm.delete(syncConflicts)
}

export async function findLocalProduct(
  orm: Orm,
  businessId: string,
  productId: string,
): Promise<unknown | null> {
  const [product] = await orm
    .select()
    .from(products)
    .where(and(eq(products.businessId, businessId), eq(products.id, productId)))
    .limit(1)
  return product ?? null
}
