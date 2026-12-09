import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { archiveProduct, createProduct, updateProduct } from '../src/repositories/products.ts'
import { DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

function baseInput(overrides: Partial<Parameters<typeof createProduct>[1]> = {}) {
  return {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    name: 'Baju Nevada',
    sku: 'NV-01',
    barcode: '2001234567893',
    unit: 'pcs',
    sellPrice: 85_000,
    costPrice: 55_000,
    initialStock: 12,
    userId: DEMO_USER_ID,
    now: 1_800_000_000_500,
    ...overrides,
  }
}

describe('createProduct', () => {
  it('creates a product with initial stock and outbox entries', async () => {
    const result = await createProduct(database, baseInput())
    expect(result.version).toBe(1)

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const product = products.find((item) => item.id === result.productId)
    expect(product?.name).toBe('Baju Nevada')
    expect(product?.stock).toBe(12)
    expect(product?.version).toBe(1)

    const movements = await database.driver.all<{ type: string; qty_delta: number }>(
      'SELECT type, qty_delta FROM stock_movements WHERE reference_id = ?',
      [result.productId],
    )
    expect(movements).toEqual([{ type: 'adjustment', qty_delta: 12 }])

    const outbox = await database.driver.all<{ type: string }>(
      'SELECT type FROM outbox ORDER BY created_at',
    )
    expect(outbox.map((row) => row.type)).toEqual(['catalog.upsert', 'stock.adjust'])
  })

  it('rejects duplicate barcodes from products and variants', async () => {
    await createProduct(database, baseInput())
    await expect(
      createProduct(database, baseInput({ name: 'Produk Lain', sku: 'NV-02' })),
    ).rejects.toThrow('Barcode sudah dipakai')

    await expect(
      createProduct(
        database,
        baseInput({
          name: 'Beras Duplikat',
          sku: 'BRS-DUP',
          barcode: '8991002100028',
        }),
      ),
    ).rejects.toThrow('Barcode sudah dipakai varian')
  })

  it('rejects duplicate SKU and invalid prices', async () => {
    await createProduct(database, baseInput())
    await expect(
      createProduct(database, baseInput({ name: 'Lain', barcode: '2001234567909' })),
    ).rejects.toThrow('SKU sudah dipakai')

    await expect(
      createProduct(database, baseInput({ sku: null, barcode: null, sellPrice: -1 })),
    ).rejects.toThrow('Harga jual')
  })
})

describe('updateProduct', () => {
  it('increments version and writes catalog.upsert', async () => {
    const created = await createProduct(database, baseInput())
    const updated = await updateProduct(database, {
      id: created.productId,
      businessId: DEMO_BUSINESS_ID,
      baseVersion: 1,
      name: 'Baju Nevada Premium',
      sku: 'NV-01',
      barcode: '2001234567893',
      unit: 'pcs',
      sellPrice: 95_000,
      costPrice: 60_000,
      userId: DEMO_USER_ID,
      now: 1_800_000_000_600,
    })

    expect(updated.version).toBe(2)
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const product = products.find((item) => item.id === created.productId)
    expect(product?.name).toBe('Baju Nevada Premium')
    expect(product?.price).toBe(95_000)
    expect(product?.version).toBe(2)

    const outbox = await database.driver.all<{ type: string }>(
      "SELECT type FROM outbox WHERE type = 'catalog.upsert'",
    )
    expect(outbox).toHaveLength(2)
  })

  it('rejects stale baseVersion', async () => {
    const created = await createProduct(database, baseInput())
    await expect(
      updateProduct(database, {
        id: created.productId,
        businessId: DEMO_BUSINESS_ID,
        baseVersion: 0,
        name: 'Baju Nevada',
        sellPrice: 85_000,
        userId: DEMO_USER_ID,
      }),
    ).rejects.toThrow('sudah berubah')
  })
})

describe('archiveProduct', () => {
  it('hides the product from the catalog and writes catalog.delete', async () => {
    const created = await createProduct(database, baseInput())
    await archiveProduct(database, {
      id: created.productId,
      businessId: DEMO_BUSINESS_ID,
      baseVersion: 1,
      userId: DEMO_USER_ID,
      now: 1_800_000_000_700,
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products.some((item) => item.id === created.productId)).toBe(false)

    const outbox = await database.driver.all<{ type: string }>(
      "SELECT type FROM outbox WHERE type = 'catalog.delete'",
    )
    expect(outbox).toHaveLength(1)
  })
})
