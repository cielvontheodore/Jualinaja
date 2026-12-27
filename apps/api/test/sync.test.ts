import {
  closeServerDatabase,
  createServerDatabase,
  migrateServerDatabase,
  type ServerDatabase,
} from '@jualinaja/db-server'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const connectionString = process.env.TEST_API_DATABASE_URL
const describeApi = connectionString ? describe : describe.skip

if (connectionString) process.env.DATABASE_URL = connectionString
process.env.BETTER_AUTH_SECRET ??= 'test-secret-at-least-32-characters-long'

const { buildApp } = await import('../src/app.ts')

const TABLES = [
  'auth_sessions',
  'auth_accounts',
  'auth_verifications',
  'change_log',
  'mutation_log',
  'refund_items',
  'refunds',
  'cash_movements',
  'payments',
  'order_items',
  'orders',
  'shifts',
  'stock_movements',
  'stock_levels',
  'product_variants',
  'products',
  'tax_rates',
  'categories',
  'device_pairings',
  'devices',
  'memberships',
  'auth_users',
  'users',
  'outlets',
  'businesses',
]

const NOW = 1_800_000_000_000

describeApi('sync push, pull, and bootstrap', () => {
  let app: ReturnType<typeof buildApp>
  let database: ServerDatabase
  let ownerToken = ''
  let ownerUserId = ''
  let businessId = ''
  let outletId = ''
  let deviceOneToken = ''
  let deviceOneId = ''
  let deviceTwoToken = ''
  let deviceTwoId = ''

  async function pairDevice(name: string) {
    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name, platform: 'web' },
    })
    expect(pairing.statusCode, pairing.body).toBe(200)
    const claim = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: pairing.json().code, name, platform: 'web' },
    })
    expect(claim.statusCode, claim.body).toBe(200)
    return claim.json() as { deviceId: string; token: string }
  }

  function productPayload() {
    return {
      baseVersion: 0,
      product: {
        id: 'product-sync-1',
        businessId,
        categoryId: null,
        name: 'Produk Sync',
        sku: 'SYNC-1',
        barcode: '9990001',
        unit: 'pcs',
        description: null,
        sellPrice: 10_000,
        costPrice: 8_000,
        trackStock: true,
        isActive: true,
        version: 1,
        updatedAt: NOW,
      },
    }
  }

  function salePayload(options: {
    orderId: string
    number: string
    deviceId: string
    subtotal?: number
    total?: number
  }) {
    const subtotal = options.subtotal ?? 10_000
    const total = options.total ?? 10_000
    return {
      order: {
        id: options.orderId,
        businessId,
        outletId,
        deviceId: options.deviceId,
        shiftId: null,
        cashierId: ownerUserId,
        number: options.number,
        status: 'completed',
        subtotal,
        itemDiscountTotal: 0,
        orderDiscountTotal: 0,
        taxTotal: 0,
        serviceCharge: 0,
        rounding: 0,
        total,
        paidTotal: total,
        changeDue: 0,
        note: null,
        clientCreatedAt: NOW,
        version: 1,
      },
      items: [
        {
          id: `${options.orderId}-item-1`,
          productId: 'product-sync-1',
          variantId: null,
          nameSnapshot: 'Produk Sync',
          skuSnapshot: 'SYNC-1',
          qty: 1,
          unitPrice: 10_000,
          unitCost: 8_000,
          discountAmount: 0,
          taxRateBps: 0,
          taxAmount: 0,
          taxInclusive: true,
          lineSubtotal: 10_000,
          lineTotal: 10_000,
          note: null,
        },
      ],
      payments: [
        {
          id: `${options.orderId}-pay-1`,
          method: 'cash',
          provider: 'manual',
          providerRef: null,
          amount: total,
          tendered: total,
          change: 0,
          status: 'paid',
          verificationStatus: 'unverified',
          metadata: null,
          createdAt: NOW,
        },
      ],
    }
  }

  function command(
    id: string,
    type: string,
    deviceId: string,
    payload: unknown,
  ): Record<string, unknown> {
    return {
      id,
      type,
      businessId,
      deviceId,
      occurredAt: NOW,
      payload,
    }
  }

  async function push(token: string, mutations: readonly Record<string, unknown>[]) {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${token}` },
      payload: { mutations },
    })
    return response
  }

  async function pull(token: string, since = 0) {
    return app.inject({
      method: 'GET',
      url: `/v1/sync/pull?since=${since}`,
      headers: { authorization: `Bearer ${token}` },
    })
  }

  beforeAll(async () => {
    database = createServerDatabase({ connectionString: connectionString as string })
    await migrateServerDatabase(database)
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
    await closeServerDatabase(database)
  })

  beforeEach(async () => {
    await database.pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`)

    const email = `sync-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`
    const registered = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: 'Owner Sync', email, password: 'password123' },
    })
    expect(registered.statusCode, registered.body).toBe(200)
    ownerToken = registered.json().token

    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: 'Toko Sync', outletCode: 'SYN', outletName: 'Outlet Sync' },
    })
    expect(onboarding.statusCode, onboarding.body).toBe(200)
    ownerUserId = onboarding.json().userId
    businessId = onboarding.json().businessId
    outletId = onboarding.json().outletId

    const first = await pairDevice('Perangkat 1')
    deviceOneToken = first.token
    deviceOneId = first.deviceId
    const second = await pairDevice('Perangkat 2')
    deviceTwoToken = second.token
    deviceTwoId = second.deviceId
  })

  it('pushes catalog changes and pulls them from another device', async () => {
    const pushed = await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
    ])
    expect(pushed.statusCode, pushed.body).toBe(200)
    expect(pushed.json().results[0]).toMatchObject({ status: 'applied' })

    const pulled = await pull(deviceTwoToken)
    expect(pulled.statusCode, pulled.body).toBe(200)
    const body = pulled.json()
    expect(body.changes).toHaveLength(1)
    expect(body.changes[0]).toMatchObject({
      entity: 'product',
      rowId: 'product-sync-1',
      op: 'insert',
    })
    expect(body.changes[0].payload.product.name).toBe('Produk Sync')
    expect(body.nextCursor).toBe(body.changes[0].seq)

    const own = await pull(deviceOneToken)
    expect(own.statusCode, own.body).toBe(200)
    expect(own.json().changes).toHaveLength(0)
    expect(own.json().nextCursor).toBeGreaterThan(0)
  })

  it('is idempotent when the same mutation is pushed repeatedly', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
    ])

    const sale = command('sale-1', 'sale.create', deviceOneId, {
      ...salePayload({ orderId: 'order-1', number: 'SYN-0001', deviceId: deviceOneId }),
    })

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await push(deviceOneToken, [sale])
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().results[0].status).toBe(attempt === 0 ? 'applied' : 'duplicate')
    }

    const orders = await database.pool.query('select count(*)::int as count from orders')
    expect(orders.rows[0].count).toBe(1)
  })

  it('accepts offline sales from two devices and keeps stock correct', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
      command('stock-1', 'stock.adjust', deviceOneId, {
        stockMovementId: 'stock-movement-1',
        productId: 'product-sync-1',
        variantId: null,
        outletId,
        qtyDelta: 10,
        type: 'adjustment',
        referenceId: 'product-sync-1',
        note: 'Stok awal',
        adjustedAt: NOW,
        adjustedBy: ownerUserId,
      }),
    ])

    const firstSale = await push(deviceOneToken, [
      command('sale-1', 'sale.create', deviceOneId, {
        ...salePayload({ orderId: 'order-1', number: 'SYN-0001', deviceId: deviceOneId }),
      }),
    ])
    expect(firstSale.statusCode, firstSale.body).toBe(200)
    expect(firstSale.json().results[0].status).toBe('applied')

    const secondSale = await push(deviceTwoToken, [
      command('sale-2', 'sale.create', deviceTwoId, {
        ...salePayload({ orderId: 'order-2', number: 'SYN-0002', deviceId: deviceTwoId }),
      }),
    ])
    expect(secondSale.statusCode, secondSale.body).toBe(200)
    expect(secondSale.json().results[0].status).toBe('applied')

    const stock = await database.pool.query(
      "select qty from stock_levels where product_id = 'product-sync-1'",
    )
    expect(Number(stock.rows[0].qty)).toBe(8)

    const orders = await database.pool.query('select count(*)::int as count from orders')
    expect(orders.rows[0].count).toBe(2)

    const pulled = await pull(deviceTwoToken)
    const entities = pulled.json().changes.map((change: { entity: string }) => change.entity)
    expect(entities).toContain('order')
    // Device 2 tidak menerima perubahan buatannya sendiri.
    expect(
      pulled.json().changes.some((change: { rowId: string }) => change.rowId === 'order-2'),
    ).toBe(false)
  })

  it('reports catalog version conflicts with the server snapshot', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
    ])

    const conflict = await push(deviceTwoToken, [
      command('catalog-2', 'catalog.upsert', deviceTwoId, {
        baseVersion: 5,
        product: {
          ...productPayload().product,
          name: 'Nama Bentrok',
          version: 6,
          updatedAt: NOW,
        },
      }),
    ])
    expect(conflict.statusCode).toBe(200)
    const result = conflict.json().results[0]
    expect(result.status).toBe('conflict')
    expect(result.code).toBe('CONFLICT')
    expect(result.data.server.version).toBe(1)
  })

  it('accepts inconsistent sale totals with needs_review', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
    ])

    const response = await push(deviceOneToken, [
      command('sale-1', 'sale.create', deviceOneId, {
        ...salePayload({
          orderId: 'order-1',
          number: 'SYN-0001',
          deviceId: deviceOneId,
          subtotal: 11_000,
        }),
      }),
    ])
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().results[0].status).toBe('applied')
    expect(response.json().results[0].data.needsReview).toBe(true)

    const order = await database.pool.query("select needs_review from orders where id = 'order-1'")
    expect(order.rows[0].needs_review).toBe(true)
  })

  it('syncs shift open, cash movement, and close', async () => {
    const shiftId = 'shift-sync-1'
    const response = await push(deviceOneToken, [
      command('shift-1', 'shift.open', deviceOneId, {
        shiftId,
        outletId,
        deviceId: deviceOneId,
        openedBy: ownerUserId,
        openingFloat: 50_000,
        openedAt: NOW,
      }),
      command('cash-1', 'shift.cash_movement', deviceOneId, {
        cashMovementId: 'cash-1',
        shiftId,
        type: 'in',
        amount: 10_000,
        reason: 'Tambah modal',
        createdBy: ownerUserId,
        createdAt: NOW,
      }),
      command('close-1', 'shift.close', deviceOneId, {
        shiftId,
        closedBy: ownerUserId,
        closedAt: NOW + 1_000,
        expectedCash: 60_000,
        countedCash: 60_000,
        difference: 0,
      }),
    ])

    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().results.map((result: { status: string }) => result.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ])

    const shift = await database.pool.query(
      "select status, expected_cash from shifts where id = 'shift-sync-1'",
    )
    expect(shift.rows[0].status).toBe('closed')
    expect(Number(shift.rows[0].expected_cash)).toBe(60_000)
  })

  it('syncs refunds and blocks voiding a refunded order', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
      command('stock-1', 'stock.adjust', deviceOneId, {
        stockMovementId: 'stock-movement-1',
        productId: 'product-sync-1',
        variantId: null,
        outletId,
        qtyDelta: 10,
        type: 'adjustment',
        referenceId: 'product-sync-1',
        note: 'Stok awal',
        adjustedAt: NOW,
        adjustedBy: ownerUserId,
      }),
      command('shift-1', 'shift.open', deviceOneId, {
        shiftId: 'shift-refund-1',
        outletId,
        deviceId: deviceOneId,
        openedBy: ownerUserId,
        openingFloat: 50_000,
        openedAt: NOW,
      }),
      command('sale-1', 'sale.create', deviceOneId, {
        ...salePayload({ orderId: 'order-refund-1', number: 'SYN-0100', deviceId: deviceOneId }),
      }),
    ])

    const refund = await push(deviceOneToken, [
      command('refund-1', 'sale.refund', deviceOneId, {
        refund: {
          id: 'refund-1',
          businessId,
          outletId,
          orderId: 'order-refund-1',
          shiftId: 'shift-refund-1',
          deviceId: deviceOneId,
          userId: ownerUserId,
          method: 'cash',
          amount: 10_000,
          reason: 'Barang dikembalikan',
          createdAt: NOW + 1_000,
        },
        items: [
          {
            id: 'refund-item-1',
            orderItemId: 'order-refund-1-item-1',
            qty: 1,
            amount: 10_000,
          },
        ],
      }),
    ])
    expect(refund.statusCode, refund.body).toBe(200)
    expect(refund.json().results[0].status).toBe('applied')

    const stock = await database.pool.query(
      "select qty from stock_levels where product_id = 'product-sync-1'",
    )
    expect(Number(stock.rows[0].qty)).toBe(10)

    const voided = await push(deviceOneToken, [
      command('void-1', 'sale.void', deviceOneId, {
        orderId: 'order-refund-1',
        number: 'SYN-0100',
        reason: 'Batal',
        voidedBy: ownerUserId,
        voidedAt: NOW + 2_000,
        items: [
          {
            orderItemId: 'order-refund-1-item-1',
            productId: 'product-sync-1',
            variantId: null,
            qty: 1,
          },
        ],
      }),
    ])
    expect(voided.statusCode, voided.body).toBe(200)
    expect(voided.json().results[0]).toMatchObject({ status: 'rejected', code: 'STATE' })
  })

  it('bootstraps products, stock, and cursor for a new device', async () => {
    await push(deviceOneToken, [
      command('catalog-1', 'catalog.upsert', deviceOneId, productPayload()),
      command('stock-1', 'stock.adjust', deviceOneId, {
        stockMovementId: 'stock-movement-1',
        productId: 'product-sync-1',
        variantId: null,
        outletId,
        qtyDelta: 7,
        type: 'adjustment',
        referenceId: 'product-sync-1',
        note: 'Stok awal',
        adjustedAt: NOW,
        adjustedBy: ownerUserId,
      }),
    ])

    const bootstrap = await app.inject({
      method: 'GET',
      url: '/v1/sync/bootstrap',
      headers: { authorization: `Bearer ${deviceTwoToken}` },
    })
    expect(bootstrap.statusCode, bootstrap.body).toBe(200)
    const body = bootstrap.json()
    expect(body.products).toHaveLength(1)
    expect(body.products[0].stock).toBe(7)
    expect(body.stockLevels).toEqual([{ productId: 'product-sync-1', variantId: null, qty: 7 }])
    expect(body.cursor).toBeGreaterThan(0)
  })

  it('menerima transaksi dengan jam client maju/mundur', async () => {
    const futureBase = salePayload({
      orderId: 'order-future',
      number: 'SYN-F001',
      deviceId: deviceOneId,
    })
    const pastBase = salePayload({
      orderId: 'order-past',
      number: 'SYN-P001',
      deviceId: deviceOneId,
    })
    const future = {
      ...futureBase,
      order: { ...futureBase.order, clientCreatedAt: NOW + 365 * 24 * 60 * 60 * 1_000 },
    }
    const past = {
      ...pastBase,
      order: { ...pastBase.order, clientCreatedAt: NOW - 365 * 24 * 60 * 60 * 1_000 },
    }

    const catalog = await push(deviceOneToken, [
      command('catalog-clock', 'catalog.upsert', deviceOneId, productPayload()),
    ])
    expect(catalog.statusCode, catalog.body).toBe(200)

    const pushed = await push(deviceOneToken, [
      command('sale-future', 'sale.create', deviceOneId, future),
      command('sale-past', 'sale.create', deviceOneId, past),
    ])
    expect(pushed.statusCode, pushed.body).toBe(200)
    expect(pushed.json().results.map((item: { status: string }) => item.status)).toEqual([
      'applied',
      'applied',
    ])

    const pulled = await pull(deviceTwoToken)
    expect(pulled.statusCode, pulled.body).toBe(200)
    const orders = pulled
      .json()
      .changes.filter((change: { entity: string }) => change.entity === 'order')
    expect(orders).toHaveLength(2)
  })

  it('menolak batch lebih dari 50 mutation', async () => {
    const mutations = Array.from({ length: 51 }, (_, index) =>
      command(
        `batch-${index}`,
        'sale.create',
        deviceOneId,
        salePayload({
          orderId: `order-batch-${index}`,
          number: `SYN-B${index}`,
          deviceId: deviceOneId,
        }),
      ),
    )
    const response = await push(deviceOneToken, mutations)
    expect(response.statusCode).toBe(400)
  })
})
