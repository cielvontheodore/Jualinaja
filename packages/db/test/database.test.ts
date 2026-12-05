import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listCategories, listProducts } from '../src/repositories/catalog.ts'
import { createSale, listRecentOrders } from '../src/repositories/orders.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('migrations and seed', () => {
  it('applies the migration once and seeds demo data', async () => {
    expect(await database.migrate()).toEqual({ applied: [] })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products).toHaveLength(20)

    const categories = await listCategories(database.orm, DEMO_BUSINESS_ID)
    expect(categories.map((category) => category.name)).toEqual([
      'Sembako',
      'Minuman',
      'Rumah Tangga',
    ])
  })

  it('is idempotent', async () => {
    const second = await database.seed()
    expect(second).toEqual({ seeded: false, businessId: DEMO_BUSINESS_ID })
  })

  it('sums variant stock at product level', async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const beras = products.find((product) => product.sku === 'BRS-5')
    expect(beras?.stock).toBe(32)
    expect(beras?.price).toBe(68_000)
    expect(beras?.categoryName).toBe('Sembako')
  })

  it('filters by query and category', async () => {
    const byQuery = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      query: 'aqua',
    })
    expect(byQuery.map((product) => product.name)).toEqual(['Aqua 600 ml'])

    const categories = await listCategories(database.orm, DEMO_BUSINESS_ID)
    const minuman = categories.find((category) => category.name === 'Minuman')
    const byCategory = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      categoryId: minuman?.id,
    })
    expect(byCategory.length).toBe(4)
  })
})

describe('createSale', () => {
  async function saleInput() {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Seed product missing')

    return {
      id: '01900000-0000-7000-8000-000000000901',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      cashierId: DEMO_USER_ID,
      number: 'TKO-261205-KSR1-0001',
      clientCreatedAt: 1_800_000_000_000,
      subtotal: 6_400,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 6_400,
      items: [
        {
          id: '01900000-0000-7000-8000-000000000902',
          productId: indomie.id,
          nameSnapshot: indomie.name,
          skuSnapshot: indomie.sku,
          qty: 2,
          unitPrice: 3_200,
          unitCost: 2_850,
          lineSubtotal: 6_400,
          lineTotal: 6_400,
        },
      ],
      payments: [
        {
          id: '01900000-0000-7000-8000-000000000903',
          method: 'cash' as const,
          amount: 6_400,
          tendered: 10_000,
        },
      ],
    }
  }

  it('writes order, payment, stock movement, stock level, and outbox', async () => {
    const events: string[] = []
    const unsubscribe = database.events.subscribe((event) => events.push(event))

    const result = await createSale(database, await saleInput())
    unsubscribe()

    expect(result).toEqual({
      orderId: '01900000-0000-7000-8000-000000000901',
      changeDue: 3_600,
    })
    expect(events).toEqual(['orders.changed', 'outbox.changed'])

    const orders = await database.driver.all<{ status: string; total: number; change_due: number }>(
      'SELECT status, total, change_due FROM orders',
    )
    expect(orders).toEqual([{ status: 'completed', total: 6_400, change_due: 3_600 }])

    const items = await database.driver.all<{ qty: number }>('SELECT qty FROM order_items')
    expect(items).toEqual([{ qty: 2 }])

    const payments = await database.driver.all<{ amount: number; change: number }>(
      'SELECT amount, change FROM payments',
    )
    expect(payments).toEqual([{ amount: 6_400, change: 3_600 }])

    const outbox = await database.driver.all<{ type: string; status: string }>(
      'SELECT type, status FROM outbox',
    )
    expect(outbox).toEqual([{ type: 'sale.create', status: 'pending' }])

    const stock = await database.driver.all<{ qty: number }>(
      'SELECT qty FROM stock_levels WHERE product_id = ?',
      ['01900000-0000-7000-8000-000000000105'],
    )
    expect(stock).toEqual([{ qty: 118 }])

    const movements = await database.driver.all<{ qty_delta: number; type: string }>(
      'SELECT qty_delta, type FROM stock_movements WHERE type = ?',
      ['sale'],
    )
    expect(movements).toEqual([{ qty_delta: -2, type: 'sale' }])

    const recent = await listRecentOrders(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(recent).toHaveLength(1)
    expect(recent[0]?.number).toBe('TKO-261205-KSR1-0001')
  })

  it('rejects invalid payment and rolls back', async () => {
    const input = await saleInput()
    const firstPayment = input.payments[0]
    if (!firstPayment) throw new Error('Sale fixture has no payment')
    const invalid = {
      ...input,
      payments: [{ ...firstPayment, amount: 1_000, tendered: 1_000 }],
    }

    await expect(createSale(database, invalid)).rejects.toThrow('insufficient')

    const orders = await database.driver.all('SELECT id FROM orders')
    expect(orders).toHaveLength(0)
  })

  it('rejects duplicate order numbers', async () => {
    const input = await saleInput()
    await createSale(database, input)
    await expect(
      createSale(database, { ...input, id: '01900000-0000-7000-8000-000000000904' }),
    ).rejects.toThrow()
  })
})
