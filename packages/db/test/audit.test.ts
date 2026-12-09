import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listAuditLogs } from '../src/repositories/audit.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { recordStockCounts } from '../src/repositories/inventory.ts'
import {
  countOwners,
  createLocalUser,
  listLocalUsers,
  updateLocalUserPin,
} from '../src/repositories/users.ts'
import { DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

const PIN_HASH = 'pbkdf2$120000$c2FsdA==$aGFzaA=='

describe('users', () => {
  it('creates users with PIN and audits changes', async () => {
    const id = await createLocalUser(database, {
      businessId: DEMO_BUSINESS_ID,
      name: 'Sari',
      role: 'cashier',
      pinHash: PIN_HASH,
      actorUserId: DEMO_USER_ID,
      now: 1_800_000_000_000,
    })

    const users = await listLocalUsers(database, DEMO_BUSINESS_ID)
    const sari = users.find((user) => user.id === id)
    expect(sari).toMatchObject({ name: 'Sari', role: 'cashier', hasPin: true })

    await updateLocalUserPin(database, {
      userId: id,
      pinHash: PIN_HASH,
      businessId: DEMO_BUSINESS_ID,
      actorUserId: DEMO_USER_ID,
      now: 1_800_000_000_001,
    })

    const logs = await listAuditLogs(database, { businessId: DEMO_BUSINESS_ID })
    expect(logs.map((log) => log.action)).toEqual(['user.pin', 'user.create'])
    expect(await countOwners(database, DEMO_BUSINESS_ID)).toBe(0)
  })
})

describe('audit', () => {
  it('records stock adjustments with actor and reason', async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    const indomie = products.find((product) => product.sku === 'IDM-G')
    if (!indomie) throw new Error('Produk tidak ada')

    await recordStockCounts(database, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
      userId: DEMO_USER_ID,
      type: 'adjustment',
      reason: 'Rusak',
      items: [{ productId: indomie.id, countedQty: 100 }],
      now: 1_800_000_000_000,
    })

    const logs = await listAuditLogs(database, { businessId: DEMO_BUSINESS_ID })
    expect(logs[0]).toMatchObject({
      action: 'stock.adjustment',
      entity: 'stock',
      userId: DEMO_USER_ID,
      detail: { reason: 'Rusak', items: 1 },
    })
  })
})
