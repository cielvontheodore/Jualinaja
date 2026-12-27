import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, getOrderDetail, voidSale } from '../src/repositories/orders.ts'
import { getShiftSummary, openShift } from '../src/repositories/shifts.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

const ORDER_ID = '01900000-0000-7000-8000-000000000901'

async function sellIndomie(input: { shiftId?: string | null; qty?: number } = {}) {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const indomie = products.find((product) => product.sku === 'IDM-G')
  if (!indomie) throw new Error('Seed product missing')
  const qty = input.qty ?? 2
  const total = indomie.price * qty

  await createSale(database, {
    id: ORDER_ID,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    shiftId: input.shiftId ?? null,
    cashierId: DEMO_USER_ID,
    number: 'TKO-261206-KSR1-0001',
    clientCreatedAt: 1_800_000_000_100,
    subtotal: total,
    itemDiscountTotal: 0,
    orderDiscountTotal: 0,
    taxTotal: 0,
    serviceCharge: 0,
    rounding: 0,
    total,
    items: [
      {
        productId: indomie.id,
        nameSnapshot: indomie.name,
        skuSnapshot: indomie.sku,
        qty,
        unitPrice: indomie.price,
        unitCost: indomie.costPrice,
        lineSubtotal: total,
        lineTotal: total,
      },
    ],
    payments: [{ method: 'cash', amount: total, tendered: total }],
  })

  return { productId: indomie.id, total }
}

async function stockOf(productId: string): Promise<number> {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  return products.find((product) => product.id === productId)?.stock ?? 0
}

describe('voidSale', () => {
  it('marks the order voided and restores stock', async () => {
    const { productId } = await sellIndomie({ qty: 2 })
    expect(await stockOf(productId)).toBe(118)

    const result = await voidSale(database, {
      orderId: ORDER_ID,
      userId: DEMO_USER_ID,
      reason: 'Salah input',
      now: 1_800_000_000_200,
    })

    expect(result).toEqual({
      orderId: ORDER_ID,
      number: 'TKO-261206-KSR1-0001',
      restoredItems: 1,
    })
    expect((await getOrderDetail(database, ORDER_ID))?.status).toBe('voided')
    expect(await stockOf(productId)).toBe(120)

    const movements = await database.driver.all<{ type: string; qty_delta: number }>(
      'SELECT type, qty_delta FROM stock_movements WHERE reference_id = ? ORDER BY created_at',
      [ORDER_ID],
    )
    expect(movements).toEqual([
      { type: 'sale', qty_delta: -2 },
      { type: 'refund', qty_delta: 2 },
    ])

    const outbox = await database.driver.all<{ type: string }>(
      'SELECT type FROM outbox ORDER BY created_at',
    )
    expect(outbox.map((row) => row.type)).toEqual(['sale.create', 'sale.void'])
  })

  it('rejects voiding twice', async () => {
    await sellIndomie()
    await voidSale(database, { orderId: ORDER_ID, userId: DEMO_USER_ID })

    await expect(voidSale(database, { orderId: ORDER_ID, userId: DEMO_USER_ID })).rejects.toThrow(
      'Hanya transaksi selesai yang bisa di-void',
    )
  })

  it('excludes voided sales from expected cash', async () => {
    const shift = await openShift(database, {
      id: '01900000-0000-7000-8000-000000000911',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      userId: DEMO_USER_ID,
      openingFloat: 100_000,
      now: 1_800_000_000_050,
    })
    await sellIndomie({ shiftId: shift.id })

    expect((await getShiftSummary(database, shift.id)).cashSales).toBe(6_400)
    await voidSale(database, { orderId: ORDER_ID, userId: DEMO_USER_ID })

    expect(await getShiftSummary(database, shift.id)).toMatchObject({
      openingFloat: 100_000,
      cashSales: 0,
      expectedCash: 100_000,
    })
  })
})
