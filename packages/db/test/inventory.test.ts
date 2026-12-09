import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import {
  getInventoryValue,
  listStockMovements,
  recordStockCounts,
} from '../src/repositories/inventory.ts'
import { DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

async function productBySku(sku: string) {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const product = products.find((item) => item.sku === sku)
  if (!product) throw new Error(`Produk ${sku} tidak ada`)
  return product
}

describe('inventory', () => {
  it('sets absolute stock and writes movement + outbox', async () => {
    const indomie = await productBySku('IDM-G')
    const changes = await recordStockCounts(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      userId: DEMO_USER_ID,
      type: 'adjustment',
      reason: 'Barang rusak',
      items: [{ productId: indomie.id, countedQty: 100 }],
      now: 1_800_000_000_000,
    })

    expect(changes).toEqual([
      {
        productId: indomie.id,
        variantId: null,
        previousQty: 120,
        countedQty: 100,
        delta: -20,
      },
    ])
    expect((await productBySku('IDM-G')).stock).toBe(100)

    const outbox = await database.driver.all<{ type: string }>(
      "SELECT type FROM outbox WHERE type = 'stock.adjust'",
    )
    expect(outbox).toHaveLength(1)

    const movements = await listStockMovements(database, {
      outletId: DEMO_OUTLET_ID,
      limit: 10,
    })
    expect(movements[0]).toMatchObject({
      qtyDelta: -20,
      type: 'adjustment',
      note: 'Barang rusak',
    })
  })

  it('skips unchanged rows and records opname drift', async () => {
    const gula = await productBySku('GLA-1')
    const telur = await productBySku('TLR-1')

    const changes = await recordStockCounts(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      userId: DEMO_USER_ID,
      type: 'opname',
      reason: 'Opname bulanan',
      items: [
        { productId: gula.id, countedQty: 30 },
        { productId: telur.id, countedQty: telur.stock },
      ],
      now: 1_800_000_000_100,
    })

    expect(changes).toHaveLength(1)
    expect(changes[0]?.delta).toBe(-2)
    expect((await productBySku('GLA-1')).stock).toBe(30)
    expect((await productBySku('TLR-1')).stock).toBe(15)

    const movements = await listStockMovements(database, {
      outletId: DEMO_OUTLET_ID,
      type: 'opname',
      limit: 10,
    })
    expect(movements).toHaveLength(1)
    expect(movements[0]?.referenceType).toBe('opname')
  })

  it('requires a reason and rejects negative counted stock', async () => {
    const indomie = await productBySku('IDM-G')
    await expect(
      recordStockCounts(database, {
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        userId: DEMO_USER_ID,
        type: 'adjustment',
        reason: '   ',
        items: [{ productId: indomie.id, countedQty: 10 }],
      }),
    ).rejects.toThrow('Alasan')

    await expect(
      recordStockCounts(database, {
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        userId: DEMO_USER_ID,
        type: 'adjustment',
        reason: 'Tes',
        items: [{ productId: indomie.id, countedQty: -1 }],
      }),
    ).rejects.toThrow('tidak negatif')
  })

  it('summarizes inventory value, low stock, and negative stock', async () => {
    const indomie = await productBySku('IDM-G')
    await recordStockCounts(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      userId: DEMO_USER_ID,
      type: 'adjustment',
      reason: 'Hampir habis',
      items: [{ productId: indomie.id, countedQty: 3 }],
    })

    const summary = await getInventoryValue(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(summary.lowStock).toBeGreaterThanOrEqual(1)
    expect(summary.value).toBeGreaterThan(0)
    expect(summary.negativeStock).toBe(0)
  })
})
