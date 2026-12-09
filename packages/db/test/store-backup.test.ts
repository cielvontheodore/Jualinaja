import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listAuditLogs } from '../src/repositories/audit.ts'
import { exportBackup, importBackup } from '../src/repositories/backup.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createProduct } from '../src/repositories/products.ts'
import { getOutlet, updateOutlet } from '../src/repositories/store.ts'
import { DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('store settings', () => {
  it('updates the outlet, writes outbox, and audits the change', async () => {
    const outlet = await getOutlet(database, DEMO_OUTLET_ID)
    if (!outlet) throw new Error('Outlet tidak ada')

    const result = await updateOutlet(database, {
      outletId: DEMO_OUTLET_ID,
      businessId: DEMO_BUSINESS_ID,
      baseVersion: outlet.version,
      name: 'Toko Baru',
      address: 'Jl. Baru 1',
      phone: '0812',
      taxMode: outlet.taxMode,
      serviceChargeBps: outlet.serviceChargeBps,
      roundingTo: 500,
      userId: DEMO_USER_ID,
      now: 1_800_000_000_000,
    })

    expect(result.version).toBe(outlet.version + 1)
    const updated = await getOutlet(database, DEMO_OUTLET_ID)
    expect(updated).toMatchObject({ name: 'Toko Baru', address: 'Jl. Baru 1', roundingTo: 500 })

    const outbox = await database.driver.all<{ type: string }>(
      "SELECT type FROM outbox WHERE type = 'outlet.update'",
    )
    expect(outbox).toHaveLength(1)

    const logs = await listAuditLogs(database, { businessId: DEMO_BUSINESS_ID })
    expect(logs[0]?.action).toBe('outlet.update')
  })

  it('rejects a stale outlet version', async () => {
    await expect(
      updateOutlet(database, {
        outletId: DEMO_OUTLET_ID,
        businessId: DEMO_BUSINESS_ID,
        baseVersion: 99,
        name: 'Bentrok',
        taxMode: 'inclusive',
        serviceChargeBps: 0,
        roundingTo: 100,
        userId: DEMO_USER_ID,
      }),
    ).rejects.toThrow('sudah berubah')
  })
})

describe('backup', () => {
  it('exports and restores the local database', async () => {
    const backup = await exportBackup(database, 1_800_000_000_000)
    expect(backup.tables.businesses).toHaveLength(1)
    expect(backup.tables.products).toHaveLength(20)

    await createProduct(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      name: 'Produk Baru',
      sku: 'NEW-1',
      barcode: '2009999999999',
      sellPrice: 10_000,
      userId: DEMO_USER_ID,
    })
    let products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products).toHaveLength(21)

    await importBackup(database, backup)
    products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products).toHaveLength(20)
  })

  it('rejects an unknown backup format', async () => {
    await expect(importBackup(database, { format: 'lain', version: 1 })).rejects.toThrow(
      'Format backup',
    )
  })
})
