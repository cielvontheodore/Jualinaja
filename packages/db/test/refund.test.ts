import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, getOrderDetail, voidSale } from '../src/repositories/orders.ts'
import { refundSale } from '../src/repositories/refunds.ts'
import { closeShift, getShiftSummary, openShift } from '../src/repositories/shifts.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

const ORDER_ID = '01900000-0000-7000-8000-000000000a01'
const SHIFT_ID = '01900000-0000-7000-8000-000000000a02'
const REFUND_ID = '01900000-0000-7000-8000-000000000a03'

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
  await openShift(database, {
    id: SHIFT_ID,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    userId: DEMO_USER_ID,
    openingFloat: 100_000,
    now: 1_800_000_000_000,
  })
})

async function sellTwoProducts() {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const indomie = products.find((product) => product.sku === 'IDM-G')
  const gula = products.find((product) => product.sku === 'GLA-1')
  if (!indomie || !gula) throw new Error('Seed products missing')

  const indomieTotal = indomie.price * 2
  const gulaTotal = gula.price
  const total = indomieTotal + gulaTotal

  await createSale(database, {
    id: ORDER_ID,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    shiftId: SHIFT_ID,
    cashierId: DEMO_USER_ID,
    number: 'TKO-261206-KSR1-0101',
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
        qty: 2,
        unitPrice: indomie.price,
        unitCost: indomie.costPrice,
        lineSubtotal: indomieTotal,
        lineTotal: indomieTotal,
      },
      {
        productId: gula.id,
        nameSnapshot: gula.name,
        skuSnapshot: gula.sku,
        qty: 1,
        unitPrice: gula.price,
        unitCost: gula.costPrice,
        lineSubtotal: gulaTotal,
        lineTotal: gulaTotal,
      },
    ],
    payments: [{ method: 'cash', amount: total, tendered: total }],
  })

  const detail = await getOrderDetail(database, ORDER_ID)
  if (!detail) throw new Error('Order missing')
  const indomieItem = detail.items.find((item) => item.productId === indomie.id)
  const gulaItem = detail.items.find((item) => item.productId === gula.id)
  if (!indomieItem || !gulaItem) throw new Error('Order items missing')

  return {
    total,
    indomie: { id: indomie.id, price: indomie.price, itemId: indomieItem.id },
    gula: { id: gula.id, price: gula.price, itemId: gulaItem.id },
  }
}

async function stockOf(productId: string): Promise<number> {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  return products.find((product) => product.id === productId)?.stock ?? 0
}

describe('refundSale', () => {
  it('refunds part of a line, restores stock, and writes outbox', async () => {
    const sale = await sellTwoProducts()
    expect(await stockOf(sale.indomie.id)).toBe(118)

    const result = await refundSale(database, {
      id: REFUND_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'cash',
      reason: 'Kemasan rusak',
      items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
      now: 1_800_000_000_200,
    })

    expect(result.amount).toBe(sale.indomie.price)
    expect(result.fullyRefunded).toBe(false)
    expect(await stockOf(sale.indomie.id)).toBe(119)

    const detail = await getOrderDetail(database, ORDER_ID)
    expect(detail?.refundTotal).toBe(sale.indomie.price)
    expect(detail?.items.find((item) => item.id === sale.indomie.itemId)?.refundedQty).toBe(1)

    const movements = await database.driver.all<{
      type: string
      qty_delta: number
      reference_type: string
    }>('SELECT type, qty_delta, reference_type FROM stock_movements WHERE reference_id = ?', [
      REFUND_ID,
    ])
    expect(movements).toEqual([{ type: 'refund', qty_delta: 1, reference_type: 'refund' }])

    const outbox = await database.driver.all<{ type: string }>(
      'SELECT type FROM outbox ORDER BY created_at',
    )
    expect(outbox.map((row) => row.type)).toEqual(['shift.open', 'sale.create', 'sale.refund'])

    const summary = await getShiftSummary(database, SHIFT_ID)
    expect(summary.cashSales).toBe(sale.total)
    expect(summary.expectedCash).toBe(100_000 + sale.total - sale.indomie.price)
  })

  it('refunds all remaining items and matches the order total', async () => {
    const sale = await sellTwoProducts()

    await refundSale(database, {
      id: REFUND_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'cash',
      items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
      now: 1_800_000_000_200,
    })

    const result = await refundSale(database, {
      id: '01900000-0000-7000-8000-000000000a04',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'cash',
      items: [
        { orderItemId: sale.indomie.itemId, qty: 1 },
        { orderItemId: sale.gula.itemId, qty: 1 },
      ],
      now: 1_800_000_000_300,
    })

    expect(result.fullyRefunded).toBe(true)
    expect(result.amount).toBe(sale.total - sale.indomie.price)
    expect((await getOrderDetail(database, ORDER_ID))?.refundTotal).toBe(sale.total)
    expect(await stockOf(sale.indomie.id)).toBe(120)
    expect(await stockOf(sale.gula.id)).toBe(32)
  })

  it('does not reduce expected cash for a non-cash refund', async () => {
    const sale = await sellTwoProducts()

    await refundSale(database, {
      id: REFUND_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'qris',
      items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
      now: 1_800_000_000_200,
    })

    const summary = await getShiftSummary(database, SHIFT_ID)
    expect(summary.cashSales).toBe(sale.total)
    expect(summary.expectedCash).toBe(100_000 + sale.total)
  })

  it('closes balanced after every cash sale is refunded', async () => {
    const sale = await sellTwoProducts()

    await refundSale(database, {
      id: REFUND_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'cash',
      items: [
        { orderItemId: sale.indomie.itemId, qty: 2 },
        { orderItemId: sale.gula.itemId, qty: 1 },
      ],
      now: 1_800_000_000_400,
    })

    expect((await getOrderDetail(database, ORDER_ID))?.refundTotal).toBe(sale.total)

    const summary = await closeShift(database, {
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      countedCash: 100_000,
      now: 1_800_000_000_500,
    })
    expect(summary).toMatchObject({
      expectedCash: 100_000,
      countedCash: 100_000,
      difference: 0,
      status: 'balanced',
    })
  })

  it('rejects refund above the remaining quantity', async () => {
    const sale = await sellTwoProducts()

    await expect(
      refundSale(database, {
        id: REFUND_ID,
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        deviceId: DEMO_DEVICE_ID,
        shiftId: SHIFT_ID,
        userId: DEMO_USER_ID,
        orderId: ORDER_ID,
        method: 'cash',
        items: [{ orderItemId: sale.indomie.itemId, qty: 3 }],
      }),
    ).rejects.toThrow('melebihi sisa')
  })

  it('rejects duplicate order items in one request', async () => {
    const sale = await sellTwoProducts()

    await expect(
      refundSale(database, {
        id: REFUND_ID,
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        deviceId: DEMO_DEVICE_ID,
        shiftId: SHIFT_ID,
        userId: DEMO_USER_ID,
        orderId: ORDER_ID,
        method: 'cash',
        items: [
          { orderItemId: sale.indomie.itemId, qty: 1 },
          { orderItemId: sale.indomie.itemId, qty: 1 },
        ],
      }),
    ).rejects.toThrow('tidak boleh dobel')
  })

  it('rejects refund on a voided order and void after refund', async () => {
    const sale = await sellTwoProducts()

    await voidSale(database, { orderId: ORDER_ID, userId: DEMO_USER_ID })
    await expect(
      refundSale(database, {
        id: REFUND_ID,
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        deviceId: DEMO_DEVICE_ID,
        shiftId: SHIFT_ID,
        userId: DEMO_USER_ID,
        orderId: ORDER_ID,
        method: 'cash',
        items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
      }),
    ).rejects.toThrow('Hanya transaksi selesai')
  })

  it('rejects voiding an order that has a refund', async () => {
    const sale = await sellTwoProducts()
    await refundSale(database, {
      id: REFUND_ID,
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: SHIFT_ID,
      userId: DEMO_USER_ID,
      orderId: ORDER_ID,
      method: 'cash',
      items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
    })

    await expect(voidSale(database, { orderId: ORDER_ID, userId: DEMO_USER_ID })).rejects.toThrow(
      'sudah pernah direfund',
    )
  })

  it('requires an open shift on the same device', async () => {
    const sale = await sellTwoProducts()

    await expect(
      refundSale(database, {
        id: REFUND_ID,
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        deviceId: 'other-device',
        shiftId: SHIFT_ID,
        userId: DEMO_USER_ID,
        orderId: ORDER_ID,
        method: 'cash',
        items: [{ orderItemId: sale.indomie.itemId, qty: 1 }],
      }),
    ).rejects.toThrow('bukan milik perangkat ini')
  })
})
