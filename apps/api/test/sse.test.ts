import {
  closeServerDatabase,
  createServerDatabase,
  migrateServerDatabase,
  type ServerDatabase,
} from '@jualinaja/db-server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout membaca SSE')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function waitForChange(response: Response): Promise<void> {
  if (!response.body) throw new Error('SSE tanpa body')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (!buffer.includes('event: change')) {
      const { value, done } = await withTimeout(reader.read(), 5_000)
      if (done) throw new Error('SSE tertutup sebelum event')
      buffer += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

describeApi('SSE sync stream', () => {
  let app: ReturnType<typeof buildApp>
  let database: ServerDatabase
  let baseUrl = ''
  let ownerToken = ''
  let deviceToken = ''
  let businessId = ''
  let deviceId = ''

  async function pushProduct(id: string, name: string) {
    const payload = {
      baseVersion: 0,
      product: {
        id,
        businessId,
        categoryId: null,
        name,
        sku: id,
        barcode: null,
        unit: 'pcs',
        description: null,
        sellPrice: 10_000,
        costPrice: 8_000,
        trackStock: true,
        isActive: true,
        version: 1,
        updatedAt: 1_800_000_000_000,
      },
    }
    const response = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${deviceToken}` },
      payload: {
        mutations: [
          {
            id: `mutation-${id}`,
            type: 'catalog.upsert',
            businessId,
            deviceId,
            occurredAt: 1_800_000_000_000,
            payload,
          },
        ],
      },
    })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().results[0].status).toBe('applied')
  }

  beforeAll(async () => {
    database = createServerDatabase({ connectionString: connectionString as string })
    await migrateServerDatabase(database)
    await database.pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`)

    app = buildApp()
    await app.ready()
    await app.listen({ port: 0, host: '127.0.0.1' })
    const address = app.server.address()
    if (!address || typeof address === 'string') throw new Error('Alamat server tidak tersedia')
    baseUrl = `http://127.0.0.1:${address.port}`

    const registered = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: 'Owner SSE', email: 'sse@example.test', password: 'password123' },
    })
    ownerToken = registered.json().token
    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: 'Toko SSE', outletCode: 'SSE', outletName: 'Outlet SSE' },
    })
    businessId = onboarding.json().businessId
    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name: 'Device SSE', platform: 'web' },
    })
    const claim = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: pairing.json().code, name: 'Device SSE', platform: 'web' },
    })
    deviceToken = claim.json().token
    deviceId = claim.json().deviceId
  })

  afterAll(async () => {
    await app.close()
    await closeServerDatabase(database)
  })

  it('mengirim event change dan menerima koneksi ulang dengan CORS', async () => {
    const headers = {
      authorization: `Bearer ${deviceToken}`,
      origin: 'http://localhost:5173',
    }

    const first = await fetch(`${baseUrl}/v1/sync/stream`, { headers })
    expect(first.status).toBe(200)
    expect(first.headers.get('content-type')).toContain('text/event-stream')
    expect(first.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    const firstEvent = waitForChange(first)
    await pushProduct('produk-sse-1', 'Produk SSE 1')
    await firstEvent

    const second = await fetch(`${baseUrl}/v1/sync/stream`, { headers })
    expect(second.status).toBe(200)
    const secondEvent = waitForChange(second)
    await pushProduct('produk-sse-2', 'Produk SSE 2')
    await secondEvent
  })
})
