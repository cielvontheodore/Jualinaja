/**
 * Load test sync: 10 perangkat menulis 50.000 transaksi, lalu perangkat
 * pengamat menarik semua perubahan lewat /v1/sync/pull.
 *
 * Jalankan dengan database khusus (akan di-TRUNCATE):
 *   DATABASE_URL=postgres://jualinaja:jualinaja@localhost:5432/jualinaja_load_test \
 *     pnpm --filter @jualinaja/api test:load
 */
process.env.DATABASE_URL ??= 'postgres://jualinaja:jualinaja@localhost:5432/jualinaja_load_test'
process.env.BETTER_AUTH_SECRET ??= 'load-test-secret-at-least-32-characters-long'

const { buildApp } = await import('../src/app.ts')
const { getServerDatabase, setupServerDatabase } = await import('../src/db.ts')

const DEVICE_COUNT = Number(process.env.LOAD_DEVICES ?? 10)
const ORDER_COUNT = Number(process.env.LOAD_ORDERS ?? 50_000)
const BATCH_SIZE = 50
const NOW = 1_800_000_000_000

const app = buildApp({
  rateLimit: {
    sync: { max: 10_000_000, windowMs: 60_000 },
    catalog: { max: 10_000_000, windowMs: 60_000 },
  },
})

async function truncateBusinessTables(): Promise<void> {
  const pool = getServerDatabase().pool
  await pool.query(`
    DO $$
    DECLARE t record;
    BEGIN
      FOR t IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
        EXECUTE format('TRUNCATE TABLE public.%I CASCADE', t.tablename);
      END LOOP;
    END $$;
  `)
}

function productPayload(businessId: string) {
  return {
    baseVersion: 0,
    product: {
      id: 'load-product',
      businessId,
      categoryId: null,
      name: 'Produk Load Test',
      sku: 'LOAD-1',
      barcode: null,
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

function salePayload(input: {
  businessId: string
  outletId: string
  deviceId: string
  cashierId: string
  deviceIndex: number
  sequence: number
}) {
  const id = `load-${input.deviceIndex}-${input.sequence}`
  const createdAt = NOW + input.sequence
  return {
    order: {
      id,
      businessId: input.businessId,
      outletId: input.outletId,
      deviceId: input.deviceId,
      shiftId: null,
      cashierId: input.cashierId,
      cashierName: 'Kasir Load',
      number: `LD${input.deviceIndex}-${String(input.sequence).padStart(5, '0')}`,
      status: 'completed',
      subtotal: 10_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 10_000,
      paidTotal: 10_000,
      changeDue: 0,
      note: null,
      clientCreatedAt: createdAt,
      version: 1,
    },
    items: [
      {
        id: `${id}-item-1`,
        productId: 'load-product',
        variantId: null,
        nameSnapshot: 'Produk Load Test',
        skuSnapshot: 'LOAD-1',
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
        id: `${id}-pay-1`,
        method: 'cash' as const,
        provider: 'manual',
        providerRef: null,
        amount: 10_000,
        tendered: 10_000,
        change: 0,
        status: 'paid' as const,
        verificationStatus: 'unverified' as const,
        metadata: null,
        createdAt,
      },
    ],
  }
}

async function main() {
  const startedAt = Date.now()
  await setupServerDatabase()
  await truncateBusinessTables()
  await app.ready()

  const registered = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { name: 'Owner Load', email: 'load@example.test', password: 'password123' },
    remoteAddress: '127.0.0.1',
  })
  if (registered.statusCode !== 200) throw new Error(`register gagal: ${registered.body}`)
  const ownerToken = registered.json().token as string

  const onboarding = await app.inject({
    method: 'POST',
    url: '/v1/onboarding',
    headers: { authorization: `Bearer ${ownerToken}` },
    payload: { businessName: 'Toko Load', outletCode: 'LOAD', outletName: 'Outlet Load' },
    remoteAddress: '127.0.0.1',
  })
  if (onboarding.statusCode !== 200) throw new Error(`onboarding gagal: ${onboarding.body}`)
  const context = onboarding.json() as { businessId: string; outletId: string; userId: string }

  async function pairDevice(name: string) {
    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name, platform: 'web' },
      remoteAddress: '127.0.0.1',
    })
    if (pairing.statusCode !== 200) throw new Error(`pairing gagal: ${pairing.body}`)
    const claim = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: pairing.json().code, name, platform: 'web' },
      remoteAddress: '127.0.0.1',
    })
    if (claim.statusCode !== 200) throw new Error(`klaim gagal: ${claim.body}`)
    return claim.json() as { deviceId: string; token: string }
  }

  const devices = []
  for (let index = 0; index < DEVICE_COUNT; index += 1) {
    devices.push(await pairDevice(`Load Device ${index + 1}`))
  }
  const observer = await pairDevice('Load Observer')

  const catalog = await app.inject({
    method: 'POST',
    url: '/v1/sync/push',
    headers: { authorization: `Bearer ${devices[0]?.token}` },
    payload: {
      mutations: [
        {
          id: 'load-catalog',
          type: 'catalog.upsert',
          businessId: context.businessId,
          deviceId: devices[0]?.deviceId,
          occurredAt: NOW,
          payload: productPayload(context.businessId),
        },
      ],
    },
  })
  if (catalog.statusCode !== 200 || catalog.json().results[0]?.status !== 'applied') {
    throw new Error(`catalog gagal: ${catalog.body}`)
  }

  const perDevice = Math.ceil(ORDER_COUNT / DEVICE_COUNT)
  let pushedTotal = 0
  const pushStarted = performance.now()

  await Promise.all(
    devices.map(async (device, deviceIndex) => {
      const first = deviceIndex * perDevice
      const last = Math.min(ORDER_COUNT, first + perDevice)
      for (let sequence = first; sequence < last; sequence += BATCH_SIZE) {
        const mutations = []
        for (let i = sequence; i < Math.min(last, sequence + BATCH_SIZE); i += 1) {
          mutations.push({
            id: `load-m-${deviceIndex}-${i}`,
            type: 'sale.create',
            businessId: context.businessId,
            deviceId: device.deviceId,
            occurredAt: NOW + i,
            payload: salePayload({
              businessId: context.businessId,
              outletId: context.outletId,
              deviceId: device.deviceId,
              cashierId: context.userId,
              deviceIndex,
              sequence: i,
            }),
          })
        }
        const response = await app.inject({
          method: 'POST',
          url: '/v1/sync/push',
          headers: { authorization: `Bearer ${device.token}` },
          payload: { mutations },
        })
        if (response.statusCode !== 200) {
          throw new Error(`push gagal: ${response.statusCode} ${response.body.slice(0, 300)}`)
        }
        const results = response.json().results as Array<{ status: string; code?: string }>
        const failed = results.find((result) => result.status !== 'applied')
        if (failed) {
          throw new Error(`mutation gagal: ${JSON.stringify(failed)}`)
        }
        pushedTotal += results.length
      }
    }),
  )
  const pushMs = performance.now() - pushStarted

  let since = 0
  let pulled = 0
  let pages = 0
  const pullStarted = performance.now()
  for (let page = 0; page < 10_000; page += 1) {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/sync/pull?since=${since}&limit=500`,
      headers: { authorization: `Bearer ${observer.token}` },
    })
    if (response.statusCode !== 200) throw new Error(`pull gagal: ${response.body}`)
    const body = response.json() as {
      changes: unknown[]
      nextCursor: number
      hasMore: boolean
    }
    pulled += body.changes.length
    pages += 1
    since = body.nextCursor
    if (!body.hasMore) break
  }
  const pullMs = performance.now() - pullStarted

  const pool = getServerDatabase().pool
  const countResult = await pool.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM orders WHERE business_id = $1',
    [context.businessId],
  )
  const orderCount = Number(countResult.rows[0]?.count ?? '0')

  console.log(
    JSON.stringify(
      {
        devices: DEVICE_COUNT,
        ordersExpected: ORDER_COUNT,
        mutationsPushed: pushedTotal,
        ordersInDb: orderCount,
        pushSeconds: Number((pushMs / 1_000).toFixed(2)),
        ordersPerSecond: Math.round(pushedTotal / (pushMs / 1_000)),
        pulledChanges: pulled,
        pullPages: pages,
        pullSeconds: Number((pullMs / 1_000).toFixed(2)),
        totalSeconds: Number(((Date.now() - startedAt) / 1_000).toFixed(2)),
      },
      null,
      2,
    ),
  )

  if (pushedTotal !== ORDER_COUNT || orderCount !== ORDER_COUNT || pulled < ORDER_COUNT) {
    throw new Error('Hasil load test tidak sesuai target')
  }

  await truncateBusinessTables()
  await app.close()
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  await app.close().catch(() => undefined)
  process.exit(1)
}
