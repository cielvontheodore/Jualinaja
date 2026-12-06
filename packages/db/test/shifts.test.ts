import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, nextOrderNumber } from '../src/repositories/orders.ts'
import {
  addCashMovement,
  closeShift,
  getActiveShift,
  getShiftSummary,
  openShift,
} from '../src/repositories/shifts.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

async function openTestShift() {
  return openShift(database, {
    id: '01900000-0000-7000-8000-000000000801',
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    userId: DEMO_USER_ID,
    openingFloat: 200_000,
    now: 1_800_000_000_000,
  })
}

async function sellWithCash(input: {
  shiftId?: string
  id: string
  number: string
  total: number
}) {
  const products = await listProducts(database.orm, {
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
  })
  const indomie = products.find((product) => product.sku === 'IDM-G')
  if (!indomie) throw new Error('Seed product missing')

  return createSale(database, {
    id: input.id,
    businessId: DEMO_BUSINESS_ID,
    outletId: DEMO_OUTLET_ID,
    deviceId: DEMO_DEVICE_ID,
    shiftId: input.shiftId ?? null,
    cashierId: DEMO_USER_ID,
    number: input.number,
    clientCreatedAt: 1_800_000_000_100,
    subtotal: input.total,
    itemDiscountTotal: 0,
    orderDiscountTotal: 0,
    taxTotal: 0,
    serviceCharge: 0,
    rounding: 0,
    total: input.total,
    items: [
      {
        productId: indomie.id,
        nameSnapshot: indomie.name,
        skuSnapshot: indomie.sku,
        qty: 1,
        unitPrice: input.total,
        unitCost: indomie.costPrice,
        lineSubtotal: input.total,
        lineTotal: input.total,
      },
    ],
    payments: [{ method: 'cash', amount: input.total, tendered: input.total + 5_000 }],
  })
}

describe('shifts', () => {
  it('opens one shift per device', async () => {
    const shift = await openTestShift()
    expect(shift.status).toBe('open')
    expect(await getActiveShift(database, { deviceId: DEMO_DEVICE_ID })).toMatchObject({
      id: shift.id,
      openingFloat: 200_000,
    })

    await expect(openTestShift()).rejects.toThrow('already open')
  })

  it('computes expected cash from cash sales and closes the shift', async () => {
    const shift = await openTestShift()
    await sellWithCash({
      shiftId: shift.id,
      id: '01900000-0000-7000-8000-000000000811',
      number: 'TKO-261205-KSR1-0001',
      total: 6_400,
    })

    const summary = await closeShift(database, {
      shiftId: shift.id,
      userId: DEMO_USER_ID,
      countedCash: 206_000,
      now: 1_800_000_000_200,
    })

    expect(summary).toEqual({
      shiftId: shift.id,
      expectedCash: 206_400,
      countedCash: 206_000,
      difference: -400,
      status: 'short',
    })
    expect(await getActiveShift(database, { deviceId: DEMO_DEVICE_ID })).toBeNull()

    const outbox = await database.driver.all<{ type: string }>(
      'SELECT type FROM outbox ORDER BY created_at',
    )
    expect(outbox.map((row) => row.type)).toEqual(['shift.open', 'sale.create', 'shift.close'])
  })

  it('records cash movements and includes them in expected cash', async () => {
    const shift = await openTestShift()

    await addCashMovement(database, {
      id: '01900000-0000-7000-8000-000000000831',
      shiftId: shift.id,
      type: 'in',
      amount: 50_000,
      reason: 'Tambah modal',
      userId: DEMO_USER_ID,
      now: 1_800_000_000_050,
    })
    await addCashMovement(database, {
      id: '01900000-0000-7000-8000-000000000832',
      shiftId: shift.id,
      type: 'out',
      amount: 20_000,
      reason: 'Beli galon',
      userId: DEMO_USER_ID,
      now: 1_800_000_000_060,
    })

    expect(await getShiftSummary(database, shift.id)).toEqual({
      openingFloat: 200_000,
      cashSales: 0,
      cashIn: 50_000,
      cashOut: 20_000,
      expectedCash: 230_000,
    })

    const outbox = await database.driver.all<{ type: string }>(
      'SELECT type FROM outbox ORDER BY created_at',
    )
    expect(outbox.map((row) => row.type)).toEqual([
      'shift.open',
      'shift.cash_movement',
      'shift.cash_movement',
    ])
  })

  it('handles 50 consecutive cash sales in one shift', async () => {
    const shift = await openTestShift()

    for (let index = 1; index <= 50; index++) {
      await sellWithCash({
        shiftId: shift.id,
        id: `01900000-0000-7000-9000-${String(index).padStart(12, '0')}`,
        number: `TKO-261205-KSR1-${String(index).padStart(4, '0')}`,
        total: 3_200,
      })
    }

    expect(await getShiftSummary(database, shift.id)).toEqual({
      openingFloat: 200_000,
      cashSales: 160_000,
      cashIn: 0,
      cashOut: 0,
      expectedCash: 360_000,
    })

    const [outbox] = await database.driver.all<{ count: number }>(
      "SELECT count(*) AS count FROM outbox WHERE type = 'sale.create'",
    )
    expect(outbox?.count).toBe(50)

    const closed = await closeShift(database, {
      shiftId: shift.id,
      userId: DEMO_USER_ID,
      countedCash: 360_000,
      now: 1_800_000_000_500,
    })
    expect(closed.status).toBe('balanced')
  })

  it('rejects closing a shift twice', async () => {
    const shift = await openTestShift()
    await closeShift(database, {
      shiftId: shift.id,
      userId: DEMO_USER_ID,
      countedCash: 200_000,
    })

    await expect(
      closeShift(database, {
        shiftId: shift.id,
        userId: DEMO_USER_ID,
        countedCash: 200_000,
      }),
    ).rejects.toThrow('already closed')
  })
})

describe('nextOrderNumber', () => {
  it('starts at 0001 and increments within the same day', async () => {
    const first = await nextOrderNumber(database, {
      businessId: DEMO_BUSINESS_ID,
      outletCode: 'TKO',
      deviceCode: 'KSR1',
      date: new Date('2026-12-05T03:00:00.000Z'),
      timeZone: 'Asia/Jakarta',
    })
    expect(first).toBe('TKO-261205-KSR1-0001')

    await sellWithCash({
      id: '01900000-0000-7000-8000-000000000821',
      number: first,
      total: 3_200,
    })

    const second = await nextOrderNumber(database, {
      businessId: DEMO_BUSINESS_ID,
      outletCode: 'TKO',
      deviceCode: 'KSR1',
      date: new Date('2026-12-05T03:00:00.000Z'),
      timeZone: 'Asia/Jakarta',
    })
    expect(second).toBe('TKO-261205-KSR1-0002')
  })
})
