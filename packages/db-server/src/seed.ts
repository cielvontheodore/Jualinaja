import { uuidv7 } from '@jualinaja/core'
import {
  DEMO_BUSINESS_ID,
  DEMO_DEVICE_ID,
  DEMO_OUTLET_ID,
  DEMO_TAX_RATE_ID,
  DEMO_USER_ID,
  SEED_CATEGORIES,
  SEED_CATEGORY_IDS,
  SEED_PRODUCTS,
  seedProductId,
  seedVariantId,
} from '@jualinaja/db'
import type { ServerDatabase } from './database.ts'
import {
  businesses,
  categories,
  devices,
  memberships,
  outlets,
  products,
  productVariants,
  stockLevels,
  stockMovements,
  taxRates,
  users,
} from './schema.ts'

export interface ServerSeedOptions {
  readonly now?: number
}

export interface ServerSeedResult {
  readonly seeded: boolean
  readonly businessId: string
}

/**
 * Seed data demo yang sama dengan SQLite lokal. Idempotent: tidak menulis apa pun
 * kalau sudah ada bisnis.
 */
export async function seedServerDatabase(
  database: ServerDatabase,
  options: ServerSeedOptions = {},
): Promise<ServerSeedResult> {
  const existing = await database.pool.query<{ id: string }>('select id from businesses limit 1')
  if ((existing.rowCount ?? 0) > 0) {
    return { seeded: false, businessId: existing.rows[0]?.id ?? DEMO_BUSINESS_ID }
  }

  const now = options.now ?? Date.now()

  await database.orm.transaction(async (tx) => {
    await tx.insert(businesses).values({
      id: DEMO_BUSINESS_ID,
      name: 'Toko Contoh',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(outlets).values({
      id: DEMO_OUTLET_ID,
      businessId: DEMO_BUSINESS_ID,
      code: 'TKO',
      name: 'Toko Contoh',
      address: 'Jl. Melati No. 12',
      phone: '081234567890',
      taxMode: 'inclusive',
      serviceChargeBps: 0,
      roundingTo: 100,
      receiptSettings: {},
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(users).values({
      id: DEMO_USER_ID,
      name: 'Rina',
      email: 'rina@example.com',
      phone: '081234567890',
      passwordHash: null,
      pinHash: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(memberships).values({
      id: '01900000-0000-7000-8000-000000000004',
      userId: DEMO_USER_ID,
      businessId: DEMO_BUSINESS_ID,
      role: 'cashier',
      outletScope: 'all',
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(devices).values({
      id: DEMO_DEVICE_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      name: 'Kasir web',
      platform: 'web',
      appVersion: '0.0.0',
      status: 'active',
      lastSeenAt: now,
      createdAt: now,
    })

    await tx.insert(taxRates).values({
      id: DEMO_TAX_RATE_ID,
      businessId: DEMO_BUSINESS_ID,
      name: 'Tanpa pajak',
      rateBps: 0,
      isInclusive: true,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(categories).values(
      SEED_CATEGORIES.map((category) => ({
        id: SEED_CATEGORY_IDS[category.key],
        businessId: DEMO_BUSINESS_ID,
        name: category.name,
        sortOrder: category.sortOrder,
        parentId: null,
        createdAt: now,
        updatedAt: now,
      })),
    )

    let movementCount = 0

    for (const [index, product] of SEED_PRODUCTS.entries()) {
      const id = seedProductId(index)
      await tx.insert(products).values({
        id,
        businessId: DEMO_BUSINESS_ID,
        categoryId: SEED_CATEGORY_IDS[product.category],
        taxRateId: DEMO_TAX_RATE_ID,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        unit: product.unit,
        description: null,
        imageKey: null,
        sellPrice: product.price,
        costPrice: product.cost,
        trackStock: true,
        lowStockThreshold: 5,
        isActive: true,
        sortOrder: index + 1,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })

      const addStock = async (input: {
        productId: string
        variantId: string | null
        qty: number
        unitCost: number
      }) => {
        const variantKey = input.variantId ?? ''
        await tx.insert(stockLevels).values({
          id: uuidv7(now + movementCount),
          outletId: DEMO_OUTLET_ID,
          productId: input.productId,
          variantId: input.variantId,
          variantKey,
          qty: input.qty,
          updatedAt: now,
        })

        await tx.insert(stockMovements).values({
          id: uuidv7(now + movementCount),
          businessId: DEMO_BUSINESS_ID,
          outletId: DEMO_OUTLET_ID,
          productId: input.productId,
          variantId: input.variantId,
          qtyDelta: input.qty,
          type: 'adjustment',
          referenceType: 'seed',
          referenceId: null,
          unitCost: input.unitCost,
          note: 'Saldo awal',
          createdBy: DEMO_USER_ID,
          createdAt: now,
        })
        movementCount += 1
      }

      if (product.variants && product.variants.length > 0) {
        for (const [variantIndex, variant] of product.variants.entries()) {
          const idVariant = seedVariantId(index, variantIndex)
          await tx.insert(productVariants).values({
            id: idVariant,
            productId: id,
            name: variant.name,
            sku: variant.sku,
            barcode: variant.barcode,
            sellPrice: variant.price,
            costPrice: variant.cost,
            isDefault: variantIndex === 0,
            sortOrder: variantIndex + 1,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          await addStock({
            productId: id,
            variantId: idVariant,
            qty: variant.stock,
            unitCost: variant.cost,
          })
        }
      } else {
        await addStock({
          productId: id,
          variantId: null,
          qty: product.stock,
          unitCost: product.cost,
        })
      }
    }
  })

  return { seeded: true, businessId: DEMO_BUSINESS_ID }
}
