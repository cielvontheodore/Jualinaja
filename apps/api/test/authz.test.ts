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

interface TestBusiness {
  readonly ownerToken: string
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly deviceToken: string
}

describeApi('authorization lintas bisnis', () => {
  let app: ReturnType<typeof buildApp>
  let database: ServerDatabase
  let a: TestBusiness
  let b: TestBusiness

  async function setupBusiness(tag: string, outletCode: string): Promise<TestBusiness> {
    const email = `${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`
    const registered = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: `Owner ${tag}`, email, password: 'password123' },
    })
    expect(registered.statusCode, registered.body).toBe(200)
    const ownerToken = registered.json().token as string

    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: `Toko ${tag}`, outletCode, outletName: `Outlet ${tag}` },
    })
    expect(onboarding.statusCode, onboarding.body).toBe(200)
    const context = onboarding.json() as { businessId: string; outletId: string }

    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name: `Device ${tag}`, platform: 'web' },
    })
    expect(pairing.statusCode, pairing.body).toBe(200)

    const claim = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: pairing.json().code, name: `Device ${tag}`, platform: 'web' },
    })
    expect(claim.statusCode, claim.body).toBe(200)

    return {
      ownerToken,
      businessId: context.businessId,
      outletId: context.outletId,
      deviceId: claim.json().deviceId as string,
      deviceToken: claim.json().token as string,
    }
  }

  function productPayload(businessId: string, id: string, name: string) {
    return {
      baseVersion: 0,
      product: {
        id,
        businessId,
        categoryId: null,
        name,
        sku: id,
        barcode: `99${id.replace(/\D/g, '').slice(-9) || '1'}`,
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

  function command(id: string, businessId: string, deviceId: string, productBusinessId: string) {
    return {
      id,
      type: 'catalog.upsert',
      businessId,
      deviceId,
      occurredAt: NOW,
      payload: productPayload(productBusinessId, `produk-${id}`, `Produk ${id}`),
    }
  }

  async function push(token: string, mutations: readonly unknown[]) {
    return app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${token}` },
      payload: { mutations },
    })
  }

  async function pull(token: string) {
    return app.inject({
      method: 'GET',
      url: '/v1/sync/pull?since=0',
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
    a = await setupBusiness('A', 'AAA')
    b = await setupBusiness('B', 'BBB')
  })

  it('menolak katalog dan outlet milik bisnis lain', async () => {
    const ownerCross = await app.inject({
      method: 'GET',
      url: `/v1/catalog?outletId=${b.outletId}`,
      headers: { authorization: `Bearer ${a.ownerToken}` },
    })
    expect(ownerCross.statusCode).toBe(403)

    const deviceCross = await app.inject({
      method: 'GET',
      url: `/v1/catalog?outletId=${b.outletId}`,
      headers: { authorization: `Bearer ${a.deviceToken}` },
    })
    expect(deviceCross.statusCode).toBe(403)

    const ownerOwn = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${a.ownerToken}` },
    })
    expect(ownerOwn.statusCode).toBe(200)
    expect(ownerOwn.json().outletId).toBe(a.outletId)

    const deviceB = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${b.deviceToken}` },
    })
    expect(deviceB.statusCode).toBe(200)
    expect(deviceB.json().outletId).toBe(b.outletId)
  })

  it('mengisolasi daftar device, pencabutan, dan pembuatan pairing', async () => {
    const listA = await app.inject({
      method: 'GET',
      url: '/v1/devices',
      headers: { authorization: `Bearer ${a.ownerToken}` },
    })
    expect(listA.statusCode).toBe(200)
    const deviceIdsA = listA.json().devices.map((device: { id: string }) => device.id)
    expect(deviceIdsA).toEqual([a.deviceId])

    const revokeCross = await app.inject({
      method: 'DELETE',
      url: `/v1/devices/${b.deviceId}`,
      headers: { authorization: `Bearer ${a.ownerToken}` },
    })
    expect(revokeCross.statusCode).toBe(404)

    const bStillActive = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${b.deviceToken}` },
    })
    expect(bStillActive.statusCode).toBe(200)

    const pairingCross = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${a.ownerToken}` },
      payload: { outletId: b.outletId },
    })
    expect(pairingCross.statusCode).toBe(403)
  })

  it('menolak push lintas bisnis dan mengisolasi pull/bootstrap', async () => {
    const pushedB = await push(b.deviceToken, [
      command('produk-b', b.businessId, b.deviceId, b.businessId),
    ])
    expect(pushedB.statusCode, pushedB.body).toBe(200)
    expect(pushedB.json().results[0].status).toBe('applied')

    const pullA = await pull(a.deviceToken)
    expect(pullA.statusCode).toBe(200)
    expect(pullA.json().changes).toHaveLength(0)

    const envelopeCross = await push(a.deviceToken, [
      command('produk-x1', b.businessId, a.deviceId, b.businessId),
    ])
    expect(envelopeCross.statusCode).toBe(200)
    expect(envelopeCross.json().results[0]).toMatchObject({
      status: 'rejected',
      code: 'FORBIDDEN',
    })

    const payloadCross = await push(a.deviceToken, [
      command('produk-x2', a.businessId, a.deviceId, b.businessId),
    ])
    expect(payloadCross.statusCode).toBe(200)
    expect(payloadCross.json().results[0]).toMatchObject({
      status: 'rejected',
      code: 'FORBIDDEN',
    })

    const bootstrapA = await app.inject({
      method: 'GET',
      url: '/v1/sync/bootstrap',
      headers: { authorization: `Bearer ${a.deviceToken}` },
    })
    expect(bootstrapA.statusCode).toBe(200)
    expect(bootstrapA.json().business.id).toBe(a.businessId)
    expect(bootstrapA.json().outlets.map((outlet: { id: string }) => outlet.id)).toEqual([
      a.outletId,
    ])
  })

  it('tidak membocorkan hasil mutation ID milik bisnis lain', async () => {
    const first = await push(b.deviceToken, [
      command('shared-mutation', b.businessId, b.deviceId, b.businessId),
    ])
    expect(first.json().results[0].status).toBe('applied')

    const collision = await push(a.deviceToken, [
      command('shared-mutation', a.businessId, a.deviceId, a.businessId),
    ])
    expect(collision.statusCode).toBe(200)
    const result = collision.json().results[0]
    expect(result).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' })
    expect(JSON.stringify(result)).not.toContain('Produk shared-mutation')

    const catalogA = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${a.deviceToken}` },
    })
    expect(catalogA.json().products).toHaveLength(0)
  })
})
