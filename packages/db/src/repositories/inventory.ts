import { uuidv7 } from '@jualinaja/core'
import { and, asc, desc, eq, gte, inArray, isNull, lte, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { outbox, products, productVariants, stockLevels, stockMovements } from '../schema.ts'
import { writeAudit } from './audit.ts'

export interface StockCountItem {
  readonly productId: string
  readonly variantId?: string | null
  readonly countedQty: number
}

export interface RecordStockCountsInput {
  readonly businessId: string
  readonly outletId: string
  readonly userId: string
  readonly reason: string
  readonly type: 'adjustment' | 'opname'
  readonly items: readonly StockCountItem[]
  readonly now?: number
}

export interface StockCountChange {
  readonly productId: string
  readonly variantId: string | null
  readonly previousQty: number
  readonly countedQty: number
  readonly delta: number
}

const EPSILON = 1e-6

function assertQty(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} harus angka tidak negatif`)
  }
}

/**
 * Catat hitung fisik. `countedQty` adalah stok akhir, bukan selisih.
 * Menulis movement + outbox `stock.adjust` dan memperbarui `stock_levels`.
 */
export async function recordStockCounts(
  database: Database,
  input: RecordStockCountsInput,
): Promise<StockCountChange[]> {
  const reason = input.reason.trim()
  if (reason.length === 0) throw new Error('Alasan penyesuaian wajib diisi')
  if (input.items.length === 0) throw new Error('Tidak ada item untuk disesuaikan')

  const now = input.now ?? Date.now()
  const batchId = uuidv7(now)
  const changes: StockCountChange[] = []

  await database.transaction(async (tx) => {
    for (const [index, item] of input.items.entries()) {
      assertQty(item.countedQty, 'Stok hitung')
      const variantId = item.variantId ?? null

      const [product] = await tx.orm
        .select({ id: products.id, costPrice: products.costPrice })
        .from(products)
        .where(and(eq(products.id, item.productId), eq(products.businessId, input.businessId)))
        .limit(1)
      if (!product) throw new Error('Produk tidak ditemukan')

      if (variantId) {
        const [variant] = await tx.orm
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(
            and(eq(productVariants.id, variantId), eq(productVariants.productId, item.productId)),
          )
          .limit(1)
        if (!variant) throw new Error('Varian tidak ditemukan')
      }

      const [level] = await tx.orm
        .select({ qty: stockLevels.qty })
        .from(stockLevels)
        .where(
          and(
            eq(stockLevels.outletId, input.outletId),
            eq(stockLevels.productId, item.productId),
            eq(stockLevels.variantKey, variantId ?? ''),
          ),
        )
        .limit(1)

      const previousQty = level?.qty ?? 0
      const delta = item.countedQty - previousQty
      if (Math.abs(delta) <= EPSILON) continue

      const movementId = uuidv7(now + index)
      await tx.orm
        .insert(stockLevels)
        .values({
          id: uuidv7(now + index),
          outletId: input.outletId,
          productId: item.productId,
          variantId,
          variantKey: variantId ?? '',
          qty: item.countedQty,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [stockLevels.outletId, stockLevels.productId, stockLevels.variantKey],
          set: { qty: item.countedQty, updatedAt: now },
        })

      await tx.orm.insert(stockMovements).values({
        id: movementId,
        businessId: input.businessId,
        outletId: input.outletId,
        productId: item.productId,
        variantId,
        qtyDelta: delta,
        type: input.type,
        referenceType: input.type,
        referenceId: input.type === 'opname' ? batchId : item.productId,
        unitCost: product.costPrice,
        note: reason,
        createdBy: input.userId,
        createdAt: now,
      })

      await tx.orm.insert(outbox).values({
        id: uuidv7(now + index),
        businessId: input.businessId,
        mutationId: movementId,
        type: 'stock.adjust',
        payload: {
          stockMovementId: movementId,
          productId: item.productId,
          variantId,
          outletId: input.outletId,
          qtyDelta: delta,
          type: input.type,
          referenceId: input.type === 'opname' ? batchId : item.productId,
          note: reason,
          adjustedAt: now,
          adjustedBy: input.userId,
        },
        status: 'pending',
        attempts: 0,
        lastError: null,
        nextRetryAt: null,
        createdAt: now,
        updatedAt: now,
      })

      changes.push({
        productId: item.productId,
        variantId,
        previousQty,
        countedQty: item.countedQty,
        delta,
      })
    }

    if (changes.length > 0) {
      await writeAudit(tx.orm, {
        businessId: input.businessId,
        outletId: input.outletId,
        userId: input.userId,
        action: `stock.${input.type}`,
        entity: 'stock',
        entityId: batchId,
        detail: { reason, items: changes.length },
        now,
      })
    }
  })

  if (changes.length > 0) {
    database.events.emit('products.changed')
    database.events.emit('outbox.changed')
  }

  return changes
}

export interface StockMovementRow {
  readonly id: string
  readonly productId: string
  readonly variantId: string | null
  readonly productName: string
  readonly sku: string | null
  readonly qtyDelta: number
  readonly type: string
  readonly note: string | null
  readonly referenceType: string | null
  readonly referenceId: string | null
  readonly createdBy: string | null
  readonly createdAt: number
}

export interface ListStockMovementsInput {
  readonly outletId: string
  readonly productId?: string
  readonly type?: string
  readonly from?: number
  readonly to?: number
  readonly limit?: number
}

export async function listStockMovements(
  database: Database,
  input: ListStockMovementsInput,
): Promise<StockMovementRow[]> {
  const conditions: SQL[] = [eq(stockMovements.outletId, input.outletId)]
  if (input.productId) conditions.push(eq(stockMovements.productId, input.productId))
  if (input.type) conditions.push(eq(stockMovements.type, input.type as never))
  if (input.from !== undefined) conditions.push(gte(stockMovements.createdAt, input.from))
  if (input.to !== undefined) conditions.push(lte(stockMovements.createdAt, input.to))

  const rows = await database.orm
    .select({
      id: stockMovements.id,
      productId: stockMovements.productId,
      variantId: stockMovements.variantId,
      productName: products.name,
      sku: products.sku,
      qtyDelta: stockMovements.qtyDelta,
      type: stockMovements.type,
      note: stockMovements.note,
      referenceType: stockMovements.referenceType,
      referenceId: stockMovements.referenceId,
      createdBy: stockMovements.createdBy,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .where(and(...conditions))
    .orderBy(desc(stockMovements.createdAt))
    .limit(input.limit ?? 100)

  return rows
}

export interface InventoryValue {
  readonly stock: number
  readonly value: number
  readonly lowStock: number
  readonly negativeStock: number
}

/** Ringkasan nilai persediaan berdasarkan cost dan stok saat ini. */
export async function getInventoryValue(
  database: Database,
  input: { readonly businessId: string; readonly outletId: string },
): Promise<InventoryValue> {
  const productsRows = await database.orm
    .select({
      id: products.id,
      costPrice: products.costPrice,
      trackStock: products.trackStock,
      threshold: products.lowStockThreshold,
      stock: sql<number>`coalesce((
        select sum(sl.qty)
        from stock_levels sl
        where sl.product_id = products.id
          and sl.outlet_id = ${input.outletId}
      ), 0)`,
    })
    .from(products)
    .where(
      and(
        eq(products.businessId, input.businessId),
        eq(products.isActive, true),
        eq(products.trackStock, true),
      ),
    )

  let totalStock = 0
  let value = 0
  let lowStock = 0
  let negativeStock = 0

  for (const row of productsRows) {
    totalStock += row.stock
    value += row.stock * row.costPrice
    if (row.stock < 0) negativeStock += 1
    else if (row.threshold > 0 && row.stock <= row.threshold) lowStock += 1
  }

  return { stock: totalStock, value, lowStock, negativeStock }
}

/** Ambil beberapa produk beserta stok untuk mode opname. */
export async function listStockCountSheet(
  database: Database,
  input: { readonly businessId: string; readonly outletId: string },
) {
  return database.orm
    .select({
      productId: products.id,
      productName: products.name,
      sku: products.sku,
      unit: products.unit,
      trackStock: products.trackStock,
      threshold: products.lowStockThreshold,
      stock: sql<number>`coalesce((
        select sum(sl.qty)
        from stock_levels sl
        where sl.product_id = products.id
          and sl.outlet_id = ${input.outletId}
      ), 0)`,
    })
    .from(products)
    .where(
      and(
        eq(products.businessId, input.businessId),
        eq(products.isActive, true),
        eq(products.trackStock, true),
      ),
    )
    .orderBy(asc(products.name))
}

export async function listStockVariants(
  database: Database,
  input: { readonly outletId: string; readonly productIds: readonly string[] },
) {
  if (input.productIds.length === 0) return []
  return database.orm
    .select({
      productId: productVariants.productId,
      variantId: productVariants.id,
      name: productVariants.name,
      sku: productVariants.sku,
      stock: sql<number>`coalesce((
        select sum(sl.qty)
        from stock_levels sl
        where sl.variant_id = product_variants.id
          and sl.outlet_id = ${input.outletId}
      ), 0)`,
    })
    .from(productVariants)
    .where(
      and(inArray(productVariants.productId, input.productIds), isNull(productVariants.deletedAt)),
    )
    .orderBy(asc(productVariants.sortOrder), asc(productVariants.name))
}
