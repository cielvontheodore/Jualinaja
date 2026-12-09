import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, getOrderDetail, voidSale } from '../src/repositories/orders.ts'
import { refundSale } from '../src/repositories/refunds.ts'
import {
  getPaymentBreakdown,
  getSalesByCashier,
  getSalesByCategory,
  getSalesByShift,
  getSalesSummary,
  getTopProducts,
} from '../src/repositories/reports.ts'
import { openShift } from '../src/repositories/shifts.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database
const NOW = 1_800_000_000_000
const RANGE = { outletId: DEMO_OUTLET_ID, from: NOW - 60_000, to: NOW + 60_000 }

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

async function sell(input: {
  id: string
  number: string
  sku: string
  qty: number
  method: 'cash' | 'qris'
  shiftId?: string | null
}) {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const product = products.find((item) => item.sku === input.sku)
  if (!product) throw new Error('Produk tidak ada')
  const total = product.price * input.qty

  await createSale(database, {
    id: input.id,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    shiftId: input.shiftId ?? null,
    cashierId: DEMO_USER_ID,
    number: input.number,
    clientCreatedAt: NOW,
    subtotal: total,
    itemDiscountTotal: 0,
    orderDiscountTotal: 0,
    taxTotal: 0,
    serviceCharge: 0,
    rounding: 0,
    total,
    items: [
      {
        productId: product.id,
        nameSnapshot: product.name,
        skuSnapshot: product.sku,
        qty: input.qty,
        unitPrice: product.price,
        unitCost: product.costPrice,
        lineSubtotal: total,
        lineTotal: total,
      },
    ],
    payments: [{ method: input.method, amount: total, tendered: total }],
  })
  return { product, total }
}

describe('reports', () => {
  it('summarizes sales, voids, refunds, payments, products, and cashiers', async () => {
    await openShift(database, {
      id: 'report-shift-1',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      userId: DEMO_USER_ID,
      openingFloat: 50_000,
    })

    const first = await sell({
      id: 'report-order-1',
      number: 'TKO-261209-KSR9-1001',
      sku: 'IDM-G',
      qty: 2,
      method: 'cash',
      shiftId: 'report-shift-1',
    })
    await sell({
      id: 'report-order-2',
      number: 'TKO-261209-KSR9-1002',
      sku: 'GLA-1',
      qty: 1,
      method: 'qris',
    })
    await voidSale(database, { orderId: 'report-order-2', userId: DEMO_USER_ID, now: NOW })

    const detail = await getOrderDetail(database, 'report-order-1')
    const item = detail?.items[0]
    if (!item) throw new Error('Item tidak ada')
    await refundSale(database, {
      id: 'report-refund-1',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: 'report-shift-1',
      userId: DEMO_USER_ID,
      orderId: 'report-order-1',
      method: 'cash',
      reason: 'Uji laporan',
      items: [{ orderItemId: item.id, qty: 1 }],
      now: NOW,
    })

    const summary = await getSalesSummary(database, RANGE)
    expect(summary.transactions).toBe(1)
    expect(summary.netSales).toBe(first.total)
    expect(summary.itemsSold).toBe(2)
    expect(summary.voidedOrders).toBe(1)
    expect(summary.refundCount).toBe(1)
    expect(summary.refundAmount).toBe(first.product.price)
    expect(summary.grossProfit).toBe(first.total - first.product.costPrice * 2)

    const payments = await getPaymentBreakdown(database, RANGE)
    expect(payments).toEqual([{ method: 'cash', count: 1, amount: first.total }])

    const top = await getTopProducts(database, RANGE)
    expect(top[0]?.name).toBe(first.product.name)
    expect(top[0]?.qty).toBe(2)

    const cashiers = await getSalesByCashier(database, RANGE)
    expect(cashiers).toEqual([
      { cashierId: DEMO_USER_ID, name: 'Rina', transactions: 1, netSales: first.total },
    ])

    const category = await getSalesByCategory(database, RANGE)
    expect(category[0]).toMatchObject({ name: 'Sembako', qty: 2, revenue: first.total })

    const shifts = await getSalesByShift(database, RANGE)
    expect(shifts[0]).toMatchObject({
      shiftId: 'report-shift-1',
      transactions: 1,
      netSales: first.total,
    })

    const filtered = await getSalesSummary(database, { ...RANGE, cashierId: 'orang-lain' })
    expect(filtered.transactions).toBe(0)
  })
})
