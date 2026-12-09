import {
  catalogUpsertPayloadSchema,
  saleCreatePayloadSchema,
  saleRefundPayloadSchema,
  stockAdjustPayloadSchema,
} from '@jualinaja/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale } from '../src/repositories/orders.ts'
import { createProduct } from '../src/repositories/products.ts'
import { refundSale } from '../src/repositories/refunds.ts'
import { getActiveShift, openShift } from '../src/repositories/shifts.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

async function outboxPayload(type: string): Promise<Record<string, unknown>> {
  const rows = await database.driver.all<{ payload: string }>(
    'SELECT payload FROM outbox WHERE type = ? ORDER BY created_at DESC',
    [type],
  )
  const row = rows[0]
  if (!row) throw new Error(`Outbox ${type} tidak ditemukan`)
  return JSON.parse(row.payload) as Record<string, unknown>
}

async function sellIndomie(input: { id: string; number: string; shiftId?: string | null }) {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const indomie = products.find((product) => product.sku === 'IDM-G')
  if (!indomie) throw new Error('Produk seed tidak ada')

  await createSale(database, {
    id: input.id,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    shiftId: input.shiftId ?? null,
    cashierId: DEMO_USER_ID,
    number: input.number,
    clientCreatedAt: 1_800_000_000_000,
    subtotal: indomie.price,
    itemDiscountTotal: 0,
    orderDiscountTotal: 0,
    taxTotal: 0,
    serviceCharge: 0,
    rounding: 0,
    total: indomie.price,
    items: [
      {
        productId: indomie.id,
        nameSnapshot: indomie.name,
        skuSnapshot: indomie.sku,
        qty: 1,
        unitPrice: indomie.price,
        unitCost: indomie.costPrice,
        lineSubtotal: indomie.price,
        lineTotal: indomie.price,
      },
    ],
    payments: [{ method: 'cash', amount: indomie.price, tendered: indomie.price }],
  })
}

describe('sync payload contract', () => {
  it('writes a complete sale.create payload', async () => {
    await sellIndomie({
      id: '01900000-0000-7000-8000-000000000b01',
      number: 'TKO-261209-KSR1-9001',
    })
    const payload = await outboxPayload('sale.create')
    const parsed = saleCreatePayloadSchema.parse(payload)

    expect(parsed.order.id).toBe('01900000-0000-7000-8000-000000000b01')
    expect(parsed.order.total).toBe(3_200)
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]?.id).toBeTruthy()
    expect(parsed.payments).toHaveLength(1)
    expect(parsed.payments[0]?.change).toBe(0)
  })

  it('writes catalog.upsert and stock.adjust payloads', async () => {
    await createProduct(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      name: 'Produk Kontrak',
      sku: 'KTR-1',
      barcode: '2009999999991',
      sellPrice: 15_000,
      costPrice: 10_000,
      initialStock: 5,
      userId: DEMO_USER_ID,
    })

    const catalog = catalogUpsertPayloadSchema.parse(await outboxPayload('catalog.upsert'))
    expect(catalog.baseVersion).toBe(0)
    expect(catalog.product.name).toBe('Produk Kontrak')

    const stock = stockAdjustPayloadSchema.parse(await outboxPayload('stock.adjust'))
    expect(stock.outletId).toBe(DEMO_OUTLET_ID)
    expect(stock.qtyDelta).toBe(5)
    expect(stock.stockMovementId).toBeTruthy()
  })

  it('writes a complete sale.refund payload', async () => {
    const shift = await openShift(database, {
      id: '01900000-0000-7000-8000-000000000b02',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      userId: DEMO_USER_ID,
      openingFloat: 50_000,
    })
    const active = await getActiveShift(database, { deviceId: DEMO_DEVICE_ID })
    expect(active?.id).toBe(shift.id)

    await sellIndomie({
      id: '01900000-0000-7000-8000-000000000b03',
      number: 'TKO-261209-KSR1-9002',
      shiftId: shift.id,
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    const detail = await database.driver.all<{ id: string }>(
      "SELECT id FROM order_items WHERE order_id = '01900000-0000-7000-8000-000000000b03'",
    )
    const orderItemId = detail[0]?.id
    if (!indomie || !orderItemId) throw new Error('Data refund tidak lengkap')

    await refundSale(database, {
      id: '01900000-0000-7000-8000-000000000b04',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: shift.id,
      userId: DEMO_USER_ID,
      orderId: '01900000-0000-7000-8000-000000000b03',
      method: 'cash',
      reason: 'Uji kontrak',
      items: [{ orderItemId, qty: 1 }],
    })

    const payload = saleRefundPayloadSchema.parse(await outboxPayload('sale.refund'))
    expect(payload.refund.shiftId).toBe(shift.id)
    expect(payload.items).toHaveLength(1)
    expect(payload.items[0]?.id).toBeTruthy()
  })
})
