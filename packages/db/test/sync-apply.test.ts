import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, getOrderDetail } from '../src/repositories/orders.ts'
import { listOutboxForSync } from '../src/repositories/outbox.ts'
import { openShift } from '../src/repositories/shifts.ts'
import { applySyncChange, storeSyncConflict } from '../src/repositories/sync.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

const NOW = 1_800_000_000_000

async function stockOf(productId: string): Promise<number> {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  return products.find((product) => product.id === productId)?.stock ?? 0
}

describe('applySyncChange', () => {
  it('applies product upserts from another device', async () => {
    await applySyncChange(database, {
      businessId: DEMO_BUSINESS_ID,
      entity: 'product',
      rowId: 'sync-product-1',
      op: 'insert',
      payload: {
        product: {
          id: 'sync-product-1',
          businessId: DEMO_BUSINESS_ID,
          categoryId: null,
          name: 'Produk Server',
          sku: 'SRV-1',
          barcode: '2007770000011',
          unit: 'pcs',
          description: null,
          sellPrice: 12_000,
          costPrice: 9_000,
          trackStock: true,
          isActive: true,
          version: 1,
          updatedAt: NOW,
        },
        variants: [],
      },
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products.find((product) => product.id === 'sync-product-1')?.name).toBe('Produk Server')
  })

  it('applies stock movements idempotently', async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Produk tidak ada')
    const initial = await stockOf(indomie.id)

    const change = {
      businessId: DEMO_BUSINESS_ID,
      entity: 'stock_movement',
      rowId: 'sync-movement-1',
      op: 'insert',
      payload: {
        id: 'sync-movement-1',
        outletId: DEMO_OUTLET_ID,
        productId: indomie.id,
        variantId: null,
        qtyDelta: 5,
        type: 'adjustment',
        referenceId: 'sync-product-1',
        note: 'Dari server',
        createdAt: NOW,
      },
    }

    await applySyncChange(database, change)
    await applySyncChange(database, change)
    expect(await stockOf(indomie.id)).toBe(initial + 5)
  })

  it('applies order aggregates and blocks duplicate movements', async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Produk tidak ada')
    const initial = await stockOf(indomie.id)

    await applySyncChange(database, {
      businessId: DEMO_BUSINESS_ID,
      entity: 'order',
      rowId: 'sync-order-1',
      op: 'insert',
      payload: {
        order: {
          id: 'sync-order-1',
          businessId: DEMO_BUSINESS_ID,
          outletId: DEMO_OUTLET_ID,
          deviceId: DEMO_DEVICE_ID,
          shiftId: null,
          cashierId: DEMO_USER_ID,
          number: 'TKO-261209-KSR9-0001',
          status: 'completed',
          subtotal: 3_200,
          itemDiscountTotal: 0,
          orderDiscountTotal: 0,
          taxTotal: 0,
          serviceCharge: 0,
          rounding: 0,
          total: 3_200,
          paidTotal: 3_200,
          changeDue: 0,
          note: null,
          clientCreatedAt: NOW,
          serverCreatedAt: NOW,
          voidedAt: null,
          voidReason: null,
          needsReview: false,
          needsReviewReason: null,
          version: 1,
        },
        items: [
          {
            id: 'sync-order-item-1',
            productId: indomie.id,
            variantId: null,
            nameSnapshot: indomie.name,
            skuSnapshot: indomie.sku,
            qty: 1,
            unitPrice: 3_200,
            unitCost: 2_850,
            discountAmount: 0,
            taxRateBps: 0,
            taxAmount: 0,
            taxInclusive: true,
            lineSubtotal: 3_200,
            lineTotal: 3_200,
            note: null,
          },
        ],
        payments: [
          {
            id: 'sync-payment-1',
            method: 'cash',
            provider: 'manual',
            providerRef: null,
            amount: 3_200,
            tendered: 3_200,
            change: 0,
            status: 'paid',
            verificationStatus: 'unverified',
            metadata: null,
            createdAt: NOW,
          },
        ],
        stockMovements: [
          {
            id: 'sync-sale-movement-1',
            outletId: DEMO_OUTLET_ID,
            productId: indomie.id,
            variantId: null,
            qtyDelta: -1,
            type: 'sale',
            referenceId: 'sync-order-1',
            note: null,
            createdAt: NOW,
          },
        ],
      },
    })

    const detail = await getOrderDetail(database, 'sync-order-1')
    expect(detail?.total).toBe(3_200)
    expect(detail?.items[0]?.name).toBe(indomie.name)
    expect(await stockOf(indomie.id)).toBe(initial - 1)

    await applySyncChange(database, {
      businessId: DEMO_BUSINESS_ID,
      entity: 'order',
      rowId: 'sync-order-1',
      op: 'update',
      payload: {
        order: {
          id: 'sync-order-1',
          businessId: DEMO_BUSINESS_ID,
          outletId: DEMO_OUTLET_ID,
          deviceId: DEMO_DEVICE_ID,
          shiftId: null,
          cashierId: DEMO_USER_ID,
          number: 'TKO-261209-KSR9-0001',
          status: 'voided',
          subtotal: 3_200,
          itemDiscountTotal: 0,
          orderDiscountTotal: 0,
          taxTotal: 0,
          serviceCharge: 0,
          rounding: 0,
          total: 3_200,
          paidTotal: 3_200,
          changeDue: 0,
          note: null,
          clientCreatedAt: NOW,
          serverCreatedAt: NOW,
          voidedAt: NOW,
          voidReason: 'Uji',
          needsReview: false,
          needsReviewReason: null,
          version: 2,
        },
        stockMovements: [
          {
            id: 'sync-void-movement-1',
            outletId: DEMO_OUTLET_ID,
            productId: indomie.id,
            variantId: null,
            qtyDelta: 1,
            type: 'refund',
            referenceId: 'sync-order-1',
            note: 'Uji',
            createdAt: NOW,
          },
        ],
      },
    })

    expect((await getOrderDetail(database, 'sync-order-1'))?.status).toBe('voided')
    expect(await stockOf(indomie.id)).toBe(initial)
  })

  it('applies refunds from the server', async () => {
    await openShift(database, {
      id: 'sync-shift-1',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      userId: DEMO_USER_ID,
      openingFloat: 10_000,
    })

    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Produk tidak ada')

    await createSale(database, {
      id: 'sync-order-refund',
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      deviceId: DEMO_DEVICE_ID,
      shiftId: 'sync-shift-1',
      cashierId: DEMO_USER_ID,
      number: 'TKO-261209-KSR9-0002',
      clientCreatedAt: NOW,
      subtotal: 3_200,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 3_200,
      items: [
        {
          productId: indomie.id,
          nameSnapshot: indomie.name,
          skuSnapshot: indomie.sku,
          qty: 1,
          unitPrice: 3_200,
          unitCost: 2_850,
          lineSubtotal: 3_200,
          lineTotal: 3_200,
        },
      ],
      payments: [{ method: 'cash', amount: 3_200, tendered: 3_200 }],
    })
    const detail = await getOrderDetail(database, 'sync-order-refund')
    const orderItem = detail?.items[0]
    if (!orderItem) throw new Error('Item order tidak ada')

    await applySyncChange(database, {
      businessId: DEMO_BUSINESS_ID,
      entity: 'refund',
      rowId: 'sync-refund-1',
      op: 'insert',
      payload: {
        refund: {
          id: 'sync-refund-1',
          businessId: DEMO_BUSINESS_ID,
          outletId: DEMO_OUTLET_ID,
          orderId: 'sync-order-refund',
          shiftId: 'sync-shift-1',
          deviceId: DEMO_DEVICE_ID,
          userId: DEMO_USER_ID,
          method: 'cash',
          amount: 3_200,
          reason: 'Uji',
          createdAt: NOW,
        },
        items: [{ id: 'sync-refund-item-1', orderItemId: orderItem.id, qty: 1, amount: 3_200 }],
        stockMovements: [],
      },
    })

    const rows = await database.driver.all<{ id: string }>(
      "SELECT id FROM refunds WHERE id = 'sync-refund-1'",
    )
    expect(rows).toHaveLength(1)
  })
})

describe('sync outbox helpers', () => {
  it('stores conflicts and filters outbox by business', async () => {
    await storeSyncConflict(database, {
      id: 'conflict-1',
      mutationId: 'mutation-1',
      entity: 'product',
      code: 'CONFLICT',
      message: 'Versi beda',
      now: NOW,
    })
    const conflicts = await database.driver.all<{ id: string }>('SELECT id FROM sync_conflicts')
    expect(conflicts).toEqual([{ id: 'conflict-1' }])

    const rows = await listOutboxForSync(database, {
      businessId: DEMO_BUSINESS_ID,
      now: NOW,
      limit: 10,
    })
    expect(rows).toEqual([])
  })
})
