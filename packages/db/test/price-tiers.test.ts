import { catalogUpsertPayloadSchema } from '@jualinaja/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createProduct, updateProduct } from '../src/repositories/products.ts'
import { applySyncChange } from '../src/repositories/sync.ts'
import { DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('price tiers', () => {
  it('stores tiers on products and in the sync payload', async () => {
    const result = await createProduct(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      name: 'Baju Grosir',
      sku: 'GRS-1',
      barcode: '2006666666666',
      sellPrice: 35_000,
      priceTiers: [
        { minQty: 3, totalPrice: 100_000 },
        { minQty: 6, totalPrice: 190_000, label: 'Lusinan' },
      ],
      userId: DEMO_USER_ID,
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const product = products.find((item) => item.id === result.productId)
    expect(product?.priceTiers.map((tier) => [tier.minQty, tier.totalPrice])).toEqual([
      [3, 100_000],
      [6, 190_000],
    ])

    const payload = await database.driver.all<{ payload: string }>(
      "SELECT payload FROM outbox WHERE type = 'catalog.upsert' AND payload LIKE '%priceTiers%'",
    )
    expect(payload.length).toBeGreaterThan(0)
    const parsed = catalogUpsertPayloadSchema.parse(JSON.parse(payload[0]?.payload ?? '{}'))
    expect(parsed.product.priceTiers).toHaveLength(2)
  })

  it('replaces tiers when a product is updated', async () => {
    const result = await createProduct(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      name: 'Baju Grosir',
      sku: 'GRS-2',
      barcode: '2006666666673',
      sellPrice: 35_000,
      priceTiers: [{ minQty: 3, totalPrice: 100_000 }],
      userId: DEMO_USER_ID,
    })

    await updateProduct(database, {
      id: result.productId,
      businessId: DEMO_BUSINESS_ID,
      baseVersion: 1,
      name: 'Baju Grosir',
      sku: 'GRS-2',
      barcode: '2006666666673',
      sellPrice: 35_000,
      priceTiers: [{ minQty: 4, totalPrice: 130_000 }],
      userId: DEMO_USER_ID,
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const product = products.find((item) => item.id === result.productId)
    expect(product?.priceTiers.map((tier) => [tier.minQty, tier.totalPrice])).toEqual([
      [4, 130_000],
    ])
  })

  it('applies tiers from a server change', async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Produk tidak ada')

    await applySyncChange(database, {
      businessId: DEMO_BUSINESS_ID,
      entity: 'product',
      rowId: indomie.id,
      op: 'update',
      payload: {
        product: {
          id: indomie.id,
          businessId: DEMO_BUSINESS_ID,
          categoryId: indomie.categoryId,
          taxRateId: indomie.taxRateId,
          name: indomie.name,
          sku: indomie.sku,
          barcode: indomie.barcode,
          unit: indomie.unit,
          description: null,
          sellPrice: indomie.price,
          costPrice: indomie.costPrice,
          trackStock: true,
          lowStockThreshold: 5,
          isActive: true,
          version: 2,
          updatedAt: 1_800_000_000_000,
          priceTiers: [
            {
              id: 'tier-sync-1',
              productId: indomie.id,
              minQty: 3,
              totalPrice: 9_000,
              label: null,
              version: 1,
              createdAt: 1_800_000_000_000,
              updatedAt: 1_800_000_000_000,
              deletedAt: null,
            },
          ],
        },
        variants: [],
      },
    })

    const after = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(after.find((item) => item.id === indomie.id)?.priceTiers[0]?.totalPrice).toBe(9_000)
  })
})
