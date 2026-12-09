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

describeApi('auth, onboarding, pairing, and catalog API', () => {
  let app: ReturnType<typeof buildApp>
  let database: ServerDatabase
  let ownerToken = ''
  let ownerEmail = ''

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
    ownerEmail = `owner-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`

    const registered = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { name: 'Owner', email: ownerEmail, password: 'password123' },
    })
    expect(registered.statusCode, registered.body).toBe(200)
    ownerToken = registered.json().token
    expect(ownerToken).toBeTruthy()
  })

  it('rejects unauthenticated catalog access', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/catalog' })
    expect(response.statusCode).toBe(401)
  })

  it('onboards a business and returns owner context', async () => {
    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        businessName: 'Warung Uji',
        outletCode: 'UJI',
        outletName: 'Outlet Uji',
      },
    })
    expect(onboarding.statusCode, onboarding.body).toBe(200)
    const context = onboarding.json()
    expect(context.businessId).toBeTruthy()
    expect(context.outletId).toBeTruthy()
    expect(context.role).toBe('owner')

    const me = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().onboarding).toMatchObject({
      businessId: context.businessId,
      outletId: context.outletId,
      role: 'owner',
    })
  })

  it('lets the owner log in and read the catalog', async () => {
    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: 'Warung Uji', outletCode: 'UJI', outletName: 'Outlet Uji' },
    })
    const context = onboarding.json()

    const login = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: ownerEmail, password: 'password123' },
    })
    expect(login.statusCode).toBe(200)
    expect(login.json().token).toBeTruthy()

    const catalog = await app.inject({
      method: 'GET',
      url: `/v1/catalog?outletId=${context.outletId}`,
      headers: { authorization: `Bearer ${login.json().token}` },
    })
    expect(catalog.statusCode, catalog.body).toBe(200)
    expect(catalog.json()).toMatchObject({
      outletId: context.outletId,
      products: [],
      categories: [],
    })
  })

  it('pairs a device, authenticates with its token, then revokes it', async () => {
    const onboarding = await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: 'Warung Uji', outletCode: 'UJI', outletName: 'Outlet Uji' },
    })
    const context = onboarding.json()

    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name: 'Tablet kasir', platform: 'web' },
    })
    expect(pairing.statusCode, pairing.body).toBe(200)
    const { code } = pairing.json()
    expect(code).toMatch(/^\d{6}$/)

    const claim = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code, name: 'Tablet kasir', platform: 'web' },
    })
    expect(claim.statusCode, claim.body).toBe(200)
    const device = claim.json()
    expect(device.token).toBeTruthy()
    expect(device.outletId).toBe(context.outletId)

    const catalog = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${device.token}` },
    })
    expect(catalog.statusCode, catalog.body).toBe(200)
    expect(catalog.json().outletId).toBe(context.outletId)

    const devices = await app.inject({
      method: 'GET',
      url: '/v1/devices',
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    expect(devices.statusCode).toBe(200)
    expect(devices.json().devices).toHaveLength(1)

    const revoked = await app.inject({
      method: 'DELETE',
      url: `/v1/devices/${device.deviceId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    expect(revoked.statusCode, revoked.body).toBe(200)

    const afterRevoke = await app.inject({
      method: 'GET',
      url: '/v1/catalog',
      headers: { authorization: `Bearer ${device.token}` },
    })
    expect(afterRevoke.statusCode).toBe(401)
  })

  it('rejects a reused pairing code', async () => {
    await app.inject({
      method: 'POST',
      url: '/v1/onboarding',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { businessName: 'Warung Uji', outletCode: 'UJI', outletName: 'Outlet Uji' },
    })

    const pairing = await app.inject({
      method: 'POST',
      url: '/v1/devices/pairings',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name: 'Tablet kasir' },
    })
    const { code } = pairing.json()

    const first = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code, name: 'Tablet kasir' },
    })
    expect(first.statusCode).toBe(200)

    const second = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code, name: 'Tablet lain' },
    })
    expect(second.statusCode).toBe(400)
  })
})
