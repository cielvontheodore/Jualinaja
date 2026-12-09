import { uuidv7 } from '@jualinaja/core'
import { and, eq, isNull, ne } from 'drizzle-orm'
import type { Database } from '../database.ts'
import type { Orm } from '../orm.ts'
import {
  outbox,
  productPriceTiers,
  products,
  productVariants,
  stockLevels,
  stockMovements,
  taxRates,
} from '../schema.ts'
import { writeAudit } from './audit.ts'

export interface CreateProductInput {
  readonly businessId: string
  readonly outletId: string
  readonly categoryId?: string | null
  readonly name: string
  readonly sku?: string | null
  readonly barcode?: string | null
  readonly unit?: string
  readonly description?: string | null
  readonly sellPrice: number
  readonly costPrice?: number
  readonly trackStock?: boolean
  readonly lowStockThreshold?: number
  readonly taxable?: boolean
  readonly priceTiers?: readonly PriceTierInput[]
  readonly initialStock?: number
  readonly userId: string
  readonly now?: number
}

export interface UpdateProductInput {
  readonly id: string
  readonly businessId: string
  readonly baseVersion: number
  readonly categoryId?: string | null
  readonly name: string
  readonly sku?: string | null
  readonly barcode?: string | null
  readonly unit?: string
  readonly description?: string | null
  readonly sellPrice: number
  readonly costPrice?: number
  readonly trackStock?: boolean
  readonly lowStockThreshold?: number
  readonly taxable?: boolean
  readonly priceTiers?: readonly PriceTierInput[]
  readonly userId: string
  readonly now?: number
}

export interface ArchiveProductInput {
  readonly id: string
  readonly businessId: string
  readonly baseVersion: number
  readonly userId: string
  readonly now?: number
}

export interface PriceTierInput {
  readonly id?: string
  readonly minQty: number
  readonly totalPrice: number
  readonly label?: string | null
}

export interface ProductWriteResult {
  readonly productId: string
  readonly version: number
}

interface NormalizedFields {
  readonly name: string
  readonly sku: string | null
  readonly barcode: string | null
  readonly unit: string
  readonly description: string | null
  readonly categoryId: string | null
  readonly sellPrice: number
  readonly costPrice: number
  readonly trackStock: boolean
  readonly lowStockThreshold: number
}

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function money(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} harus bilangan bulat rupiah yang tidak negatif`)
  }
  return value
}

function normalizeThreshold(value: number | undefined): number {
  const threshold = value ?? 0
  if (!Number.isSafeInteger(threshold) || threshold < 0) {
    throw new Error('Ambang stok rendah harus bilangan bulat tidak negatif')
  }
  return threshold
}

function normalizePriceTiers(
  tiers: readonly PriceTierInput[] | undefined,
): Array<{ id: string; minQty: number; totalPrice: number; label: string | null }> {
  if (!tiers) return []
  return tiers.map((tier) => {
    if (!Number.isInteger(tier.minQty) || tier.minQty < 2) {
      throw new Error('Qty minimum harga bertingkat harus bilangan bulat minimal 2')
    }
    if (!Number.isSafeInteger(tier.totalPrice) || tier.totalPrice < 0) {
      throw new Error('Harga bertingkat harus rupiah bulat tidak negatif')
    }
    return {
      id: tier.id ?? '',
      minQty: tier.minQty,
      totalPrice: tier.totalPrice,
      label: cleanText(tier.label),
    }
  })
}

async function writePriceTiers(
  orm: Orm,
  productId: string,
  tiers: readonly PriceTierInput[] | undefined,
  now: number,
): Promise<
  Array<{
    id: string
    productId: string
    minQty: number
    totalPrice: number
    label: string | null
    version: number
    createdAt: number
    updatedAt: number
    deletedAt: null
  }>
> {
  await orm.delete(productPriceTiers).where(eq(productPriceTiers.productId, productId))
  const normalized = normalizePriceTiers(tiers)
  const rows = normalized.map((tier) => ({
    id: tier.id || uuidv7(now),
    productId,
    minQty: tier.minQty,
    totalPrice: tier.totalPrice,
    label: tier.label,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }))
  if (rows.length > 0) await orm.insert(productPriceTiers).values(rows)
  return rows
}

function normalizeFields(input: {
  readonly name: string
  readonly sku?: string | null
  readonly barcode?: string | null
  readonly unit?: string
  readonly description?: string | null
  readonly categoryId?: string | null
  readonly sellPrice: number
  readonly costPrice?: number
  readonly trackStock?: boolean
  readonly lowStockThreshold?: number
}): NormalizedFields {
  const name = input.name.trim()
  if (name.length === 0) throw new Error('Nama produk wajib diisi')

  const unit = input.unit?.trim() || 'pcs'
  const barcode = cleanText(input.barcode)

  return {
    name,
    sku: cleanText(input.sku),
    barcode,
    unit,
    description: cleanText(input.description),
    categoryId: input.categoryId ?? null,
    sellPrice: money(input.sellPrice, 'Harga jual'),
    costPrice: money(input.costPrice ?? 0, 'Harga modal'),
    trackStock: input.trackStock ?? true,
    lowStockThreshold: normalizeThreshold(input.lowStockThreshold),
  }
}

/** Cegah barcode/SKU bentrok dengan produk lain maupun barcode varian. */
async function assertUnique(
  orm: Orm,
  input: {
    readonly businessId: string
    readonly productId: string
    readonly sku: string | null
    readonly barcode: string | null
  },
): Promise<void> {
  if (input.sku) {
    const [hit] = await orm
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.businessId, input.businessId),
          eq(products.sku, input.sku),
          ne(products.id, input.productId),
        ),
      )
      .limit(1)
    if (hit) throw new Error('SKU sudah dipakai produk lain')
  }

  if (!input.barcode) return

  const [productHit] = await orm
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.businessId, input.businessId),
        eq(products.barcode, input.barcode),
        ne(products.id, input.productId),
      ),
    )
    .limit(1)
  if (productHit) throw new Error('Barcode sudah dipakai produk lain')

  const [variantHit] = await orm
    .select({ id: productVariants.id })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(
      and(
        eq(products.businessId, input.businessId),
        eq(productVariants.barcode, input.barcode),
        isNull(productVariants.deletedAt),
        ne(productVariants.productId, input.productId),
      ),
    )
    .limit(1)
  if (variantHit) throw new Error('Barcode sudah dipakai varian produk lain')
}

function productPayload(
  id: string,
  businessId: string,
  fields: NormalizedFields,
  taxRateId: string | null,
  priceTiers: ReadonlyArray<{
    id: string
    minQty: number
    totalPrice: number
    label: string | null
    version: number
    createdAt: number
    updatedAt: number
    deletedAt: number | null
  }>,
  version: number,
  updatedAt: number,
): Record<string, unknown> {
  return {
    id,
    businessId,
    categoryId: fields.categoryId,
    taxRateId,
    name: fields.name,
    sku: fields.sku,
    barcode: fields.barcode,
    unit: fields.unit,
    description: fields.description,
    sellPrice: fields.sellPrice,
    costPrice: fields.costPrice,
    trackStock: fields.trackStock,
    lowStockThreshold: fields.lowStockThreshold,
    isActive: true,
    version,
    updatedAt,
    priceTiers,
  }
}

export async function createProduct(
  database: Database,
  input: CreateProductInput,
): Promise<ProductWriteResult> {
  const fields = normalizeFields(input)
  const now = input.now ?? Date.now()
  const id = uuidv7(now)
  const initialStock = input.initialStock ?? 0
  if (!Number.isFinite(initialStock) || initialStock < 0) {
    throw new Error('Stok awal tidak boleh negatif')
  }

  const result = await database.transaction(async (tx) => {
    await assertUnique(tx.orm, {
      businessId: input.businessId,
      productId: id,
      sku: fields.sku,
      barcode: fields.barcode,
    })

    const [defaultTax] = await tx.orm
      .select({ id: taxRates.id })
      .from(taxRates)
      .where(and(eq(taxRates.businessId, input.businessId), eq(taxRates.isDefault, true)))
      .limit(1)
    const taxRateId = input.taxable === false ? null : (defaultTax?.id ?? null)

    await tx.orm.insert(products).values({
      id,
      businessId: input.businessId,
      categoryId: fields.categoryId,
      taxRateId,
      name: fields.name,
      sku: fields.sku,
      barcode: fields.barcode,
      unit: fields.unit,
      description: fields.description,
      imageKey: null,
      sellPrice: fields.sellPrice,
      costPrice: fields.costPrice,
      trackStock: fields.trackStock,
      lowStockThreshold: fields.lowStockThreshold,
      isActive: true,
      sortOrder: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })

    const tierRows = await writePriceTiers(tx.orm, id, input.priceTiers, now)

    if (initialStock > 0) {
      const stockMovementId = uuidv7(now)
      await tx.orm.insert(stockLevels).values({
        id: uuidv7(now),
        outletId: input.outletId,
        productId: id,
        variantId: null,
        variantKey: '',
        qty: initialStock,
        updatedAt: now,
      })

      await tx.orm.insert(stockMovements).values({
        id: stockMovementId,
        businessId: input.businessId,
        outletId: input.outletId,
        productId: id,
        variantId: null,
        qtyDelta: initialStock,
        type: 'adjustment',
        referenceType: 'product',
        referenceId: id,
        unitCost: fields.costPrice,
        note: 'Stok awal',
        createdBy: input.userId,
        createdAt: now,
      })

      await tx.orm.insert(outbox).values({
        id: uuidv7(now),
        businessId: input.businessId,
        mutationId: `stock-initial-${id}`,
        type: 'stock.adjust',
        payload: {
          stockMovementId,
          productId: id,
          variantId: null,
          outletId: input.outletId,
          qtyDelta: initialStock,
          type: 'adjustment',
          referenceId: id,
          note: 'Stok awal',
          adjustedAt: now,
          adjustedBy: input.userId,
        },
        status: 'pending',
        attempts: 0,
        lastError: null,
        nextRetryAt: null,
        createdAt: now + 1,
        updatedAt: now + 1,
      })
    }

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `catalog-${id}-1`,
      type: 'catalog.upsert',
      payload: {
        baseVersion: 0,
        product: productPayload(id, input.businessId, fields, taxRateId, tierRows, 1, now),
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
      action: 'product.create',
      entity: 'product',
      entityId: id,
      detail: { name: fields.name },
      now,
    })

    return { productId: id, version: 1 }
  })

  database.events.emit('products.changed')
  database.events.emit('outbox.changed')
  return result
}

export async function updateProduct(
  database: Database,
  input: UpdateProductInput,
): Promise<ProductWriteResult> {
  const fields = normalizeFields(input)
  const now = input.now ?? Date.now()

  const result = await database.transaction(async (tx) => {
    const [existing] = await tx.orm
      .select({ id: products.id, version: products.version, deletedAt: products.deletedAt })
      .from(products)
      .where(and(eq(products.id, input.id), eq(products.businessId, input.businessId)))
      .limit(1)

    if (!existing) throw new Error('Produk tidak ditemukan')
    if (existing.deletedAt) throw new Error('Produk sudah dinonaktifkan')
    if (existing.version !== input.baseVersion) {
      throw new Error('Produk sudah berubah di perangkat lain. Muat ulang dulu.')
    }

    await assertUnique(tx.orm, {
      businessId: input.businessId,
      productId: input.id,
      sku: fields.sku,
      barcode: fields.barcode,
    })

    const [defaultTax] = await tx.orm
      .select({ id: taxRates.id })
      .from(taxRates)
      .where(and(eq(taxRates.businessId, input.businessId), eq(taxRates.isDefault, true)))
      .limit(1)
    const taxRateId = input.taxable === false ? null : (defaultTax?.id ?? null)

    const version = existing.version + 1
    await tx.orm
      .update(products)
      .set({
        categoryId: fields.categoryId,
        taxRateId,
        name: fields.name,
        sku: fields.sku,
        barcode: fields.barcode,
        unit: fields.unit,
        description: fields.description,
        sellPrice: fields.sellPrice,
        costPrice: fields.costPrice,
        trackStock: fields.trackStock,
        lowStockThreshold: fields.lowStockThreshold,
        version,
        updatedAt: now,
      })
      .where(eq(products.id, input.id))

    const tierRows = await writePriceTiers(tx.orm, input.id, input.priceTiers, now)

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `catalog-${input.id}-${version}`,
      type: 'catalog.upsert',
      payload: {
        baseVersion: input.baseVersion,
        product: productPayload(
          input.id,
          input.businessId,
          fields,
          taxRateId,
          tierRows,
          version,
          now,
        ),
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
      action: 'product.update',
      entity: 'product',
      entityId: input.id,
      detail: { name: fields.name, version },
      now,
    })

    return { productId: input.id, version }
  })

  database.events.emit('products.changed')
  database.events.emit('outbox.changed')
  return result
}

/** Nonaktifkan produk tanpa menghapus riwayat transaksi. */
export async function archiveProduct(
  database: Database,
  input: ArchiveProductInput,
): Promise<ProductWriteResult> {
  const now = input.now ?? Date.now()

  const result = await database.transaction(async (tx) => {
    const [existing] = await tx.orm
      .select({ id: products.id, version: products.version, deletedAt: products.deletedAt })
      .from(products)
      .where(and(eq(products.id, input.id), eq(products.businessId, input.businessId)))
      .limit(1)

    if (!existing) throw new Error('Produk tidak ditemukan')
    if (existing.deletedAt) throw new Error('Produk sudah dinonaktifkan')
    if (existing.version !== input.baseVersion) {
      throw new Error('Produk sudah berubah di perangkat lain. Muat ulang dulu.')
    }

    const version = existing.version + 1
    await tx.orm
      .update(products)
      .set({ isActive: false, deletedAt: now, version, updatedAt: now })
      .where(eq(products.id, input.id))

    await tx.orm.insert(outbox).values({
      id: uuidv7(now),
      businessId: input.businessId,
      mutationId: `catalog-delete-${input.id}-${version}`,
      type: 'catalog.delete',
      payload: {
        productId: input.id,
        baseVersion: input.baseVersion,
        deletedAt: now,
        deletedBy: input.userId,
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
      action: 'product.archive',
      entity: 'product',
      entityId: input.id,
      detail: { version },
      now,
    })

    return { productId: input.id, version }
  })

  database.events.emit('products.changed')
  database.events.emit('outbox.changed')
  return result
}

/** Cek apakah barcode sudah dipakai (produk atau varian) di bisnis ini. */
export async function isBarcodeTaken(
  orm: Orm,
  businessId: string,
  barcode: string,
  excludeProductId?: string,
): Promise<boolean> {
  const [productHit] = await orm
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.businessId, businessId),
        eq(products.barcode, barcode),
        excludeProductId ? ne(products.id, excludeProductId) : undefined,
      ),
    )
    .limit(1)
  if (productHit) return true

  const [variantHit] = await orm
    .select({ id: productVariants.id })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(
      and(
        eq(products.businessId, businessId),
        eq(productVariants.barcode, barcode),
        isNull(productVariants.deletedAt),
        excludeProductId ? ne(productVariants.productId, excludeProductId) : undefined,
      ),
    )
    .limit(1)
  return Boolean(variantHit)
}
