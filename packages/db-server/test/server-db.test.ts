import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  closeServerDatabase,
  createServerDatabase,
  getServerBusiness,
  listServerCategories,
  listServerProducts,
  migrateServerDatabase,
  type ServerDatabase,
  seedServerDatabase,
} from '../src/index.ts'

const connectionString = process.env.TEST_DATABASE_URL
const describeDatabase = connectionString ? describe : describe.skip

const TABLES = [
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
  'devices',
  'memberships',
  'users',
  'outlets',
  'businesses',
]

describeDatabase('server database', () => {
  let database: ServerDatabase

  beforeAll(async () => {
    database = createServerDatabase({ connectionString: connectionString as string })
    await migrateServerDatabase(database)
  })

  afterAll(async () => {
    await closeServerDatabase(database)
  })

  beforeEach(async () => {
    await database.pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`)
  })

  it('seeds demo data once', async () => {
    const first = await seedServerDatabase(database, { now: 1_800_000_000_000 })
    expect(first.seeded).toBe(true)

    const second = await seedServerDatabase(database)
    expect(second.seeded).toBe(false)

    const products = await listServerProducts(database.orm, {
      businessId: first.businessId,
      outletId: '01900000-0000-7000-8000-000000000002',
    })
    expect(products).toHaveLength(20)
    expect(products.reduce((sum, product) => sum + product.variants.length, 0)).toBe(4)

    const categories = await listServerCategories(database.orm, first.businessId)
    expect(categories.map((category) => category.name)).toEqual([
      'Sembako',
      'Minuman',
      'Rumah Tangga',
    ])
  })

  it('returns stock and variants from server catalog', async () => {
    const seed = await seedServerDatabase(database)
    const products = await listServerProducts(database.orm, {
      businessId: seed.businessId,
      outletId: '01900000-0000-7000-8000-000000000002',
    })

    const indomie = products.find((product) => product.sku === 'IDM-G')
    expect(indomie?.stock).toBe(120)

    const beras = products.find((product) => product.sku === 'BRS-5')
    expect(beras?.variants.map((variant) => variant.name)).toEqual(['5 kg', '10 kg'])
    expect(beras?.variants.find((variant) => variant.name === '10 kg')?.stock).toBe(8)

    const search = await listServerProducts(database.orm, {
      businessId: seed.businessId,
      outletId: '01900000-0000-7000-8000-000000000002',
      query: 'gula',
    })
    expect(search.map((product) => product.name)).toEqual(['Gula Pasir 1 kg'])
  })

  it('exposes the seeded business', async () => {
    const seed = await seedServerDatabase(database)
    expect(await getServerBusiness(database.orm, seed.businessId)).toEqual({
      id: seed.businessId,
      name: 'Toko Contoh',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
    })
    expect(await getServerBusiness(database.orm, 'missing')).toBeNull()
  })

  it('reports connectivity through the pool', async () => {
    await expect(database.pool.query('select 1')).resolves.toBeDefined()
  })
})
