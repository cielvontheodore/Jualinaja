import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { getSalesSummary } from '../src/repositories/reports.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('report performance', () => {
  it('summarizes 50 thousand orders under 2 seconds', async () => {
    const now = 1_800_000_000_000

    await database.driver.run(
      `
      WITH RECURSIVE
        digits(d) AS (SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
          UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9),
        numbers(n) AS (
          SELECT a.d + b.d * 10 + c.d * 100 + d.d * 1000 + e.d * 10000 AS n
          FROM digits a, digits b, digits c, digits d, digits e
          WHERE a.d + b.d * 10 + c.d * 100 + d.d * 1000 + e.d * 10000 < 50000
        )
      INSERT INTO orders (
        id, business_id, outlet_id, device_id, shift_id, cashier_id, customer_id, number, status,
        subtotal, item_discount_total, order_discount_total, tax_total, service_charge, rounding,
        total, paid_total, change_due, note, client_created_at, server_created_at, voided_at,
        void_reason, needs_review, needs_review_reason, version
      )
      SELECT
        'perf-order-' || n, ?, ?, ?, NULL, ?, NULL, 'PERF-' || n, 'completed',
        10000, 0, 0, 0, 0, 0, 10000, 10000, 0, NULL, ?, NULL, NULL, NULL, 0, NULL, 1
      FROM numbers
      `,
      [DEMO_BUSINESS_ID, DEMO_OUTLET_ID, DEMO_DEVICE_ID, DEMO_USER_ID, now],
    )

    await database.driver.run(
      `
      INSERT INTO order_items (
        id, order_id, product_id, variant_id, name_snapshot, sku_snapshot, qty, unit_price,
        unit_cost, discount_amount, tax_rate_bps, tax_amount, tax_inclusive, line_subtotal,
        line_total, note
      )
      SELECT
        'perf-item-' || replace(id, 'perf-order-', ''), id, NULL, NULL, 'Item', NULL, 1, 10000,
        8000, 0, 0, 0, 1, 10000, 10000, NULL
      FROM orders WHERE id LIKE 'perf-order-%'
      `,
    )

    const started = performance.now()
    const summary = await getSalesSummary(database, {
      outletId: DEMO_OUTLET_ID,
      from: now - 1,
      to: now + 1,
    })
    const elapsed = performance.now() - started

    expect(summary.transactions).toBe(50_000)
    expect(summary.netSales).toBe(500_000_000)
    expect(elapsed).toBeLessThan(2_000)
  }, 60_000)
})
