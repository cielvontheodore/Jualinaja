import { type CartLineInput, type OrderPricing, priceOrder, type TaxRate } from '@jualinaja/core'
import { formatRupiah, type ReceiptDocument, renderReceiptText } from '@jualinaja/printing'
import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import { listProducts } from '../src/repositories/catalog.ts'
import { createSale, getOrderDetail } from '../src/repositories/orders.ts'
import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '../src/seed.ts'

const TOTAL_TRANSACTIONS = 200
const EXCLUSIVE_11: TaxRate = { bps: 1_100, inclusive: false }
const INCLUSIVE_11: TaxRate = { bps: 1_100, inclusive: true }

interface Random {
  next(): number
}

function seededRandom(seed: number): Random {
  let state = seed >>> 0
  return {
    next() {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
      return state / 0x1_0000_0000
    },
  }
}

function pick<T>(random: Random, values: readonly T[]): T {
  const value = values[Math.floor(random.next() * values.length)]
  if (value === undefined) throw new Error('Cannot pick from empty list')
  return value
}

function randInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random.next() * (max - min + 1))
}

function receiptFromDetail(
  detail: NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>,
): ReceiptDocument {
  return {
    store: { name: 'Toko Contoh', address: 'Jl. Melati No. 12' },
    meta: {
      number: detail.number,
      createdAt: detail.clientCreatedAt,
      cashier: 'Rina',
      device: 'KSR1',
    },
    items: detail.items.map((item) => ({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineSubtotal: item.lineSubtotal,
      discountAmount: item.discountAmount,
      note: item.note,
    })),
    totals: {
      subtotal: detail.subtotal,
      itemDiscountTotal: detail.itemDiscountTotal,
      orderDiscountTotal: detail.orderDiscountTotal,
      taxTotal: detail.taxTotal,
      serviceCharge: detail.serviceCharge,
      rounding: detail.rounding,
      total: detail.total,
    },
    payments: detail.payments.map((payment) => ({
      id: payment.id,
      method: payment.method,
      tendered: payment.tendered,
      reference: payment.providerRef,
    })),
    changeDue: detail.changeDue,
    footer: ['Terima kasih'],
  }
}

function totalLine(text: string): string {
  const line = text.split('\n').find((row) => row.trimStart().startsWith('TOTAL'))
  if (!line) throw new Error('Baris TOTAL tidak ditemukan di struk')
  return line
}

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('G2 receipt totals', () => {
  it(`matches order totals for ${TOTAL_TRANSACTIONS} random transactions`, async () => {
    const products = await listProducts(database.orm, {
      businessId: DEMO_BUSINESS_ID,
      outletId: DEMO_OUTLET_ID,
    })
    expect(products.length).toBeGreaterThan(0)

    const random = seededRandom(0x6a_75_61_6c)
    let receiptsChecked = 0

    for (let index = 0; index < TOTAL_TRANSACTIONS; index += 1) {
      const taxMode = pick(random, ['none', 'exclusive', 'inclusive'] as const)
      const tax: TaxRate | undefined =
        taxMode === 'none' ? undefined : taxMode === 'exclusive' ? EXCLUSIVE_11 : INCLUSIVE_11

      const itemCount = randInt(random, 1, 4)
      const picked: Array<{ product: (typeof products)[number]; line: CartLineInput }> = []
      for (let lineIndex = 0; lineIndex < itemCount; lineIndex += 1) {
        const product = pick(random, products)
        const discount =
          random.next() < 0.35
            ? ({ kind: 'percent', bps: pick(random, [500, 1_000] as const) } as const)
            : undefined
        picked.push({
          product,
          line: {
            id: `line-${lineIndex}`,
            unitPrice: product.price,
            qty: randInt(random, 1, 3),
            ...(discount ? { discount } : {}),
            ...(tax ? { tax } : {}),
          },
        })
      }
      const lines: CartLineInput[] = picked.map((entry) => entry.line)

      const orderDiscount =
        random.next() < 0.25
          ? ({ kind: 'percent', bps: pick(random, [500, 1_000] as const) } as const)
          : undefined
      const serviceChargeBps = random.next() < 0.2 ? 500 : 0
      const roundingTo = pick(random, [0, 100, 500] as const)

      const pricing: OrderPricing = priceOrder({
        lines,
        ...(orderDiscount ? { orderDiscount } : {}),
        serviceChargeBps,
        roundingTo,
      })

      const saleItems = picked.map(({ product, line }, lineIndex) => {
        const priced = pricing.lines.find((candidate) => candidate.id === line.id)
        if (!priced) throw new Error('Priced line missing')
        return {
          productId: product.id,
          nameSnapshot: product.name,
          skuSnapshot: product.sku,
          qty: line.qty,
          unitPrice: line.unitPrice,
          unitCost: product.costPrice,
          discountAmount: priced.lineDiscount,
          taxRateBps: line.tax?.bps ?? 0,
          taxAmount: priced.taxAmount,
          taxInclusive: line.tax?.inclusive ?? true,
          lineSubtotal: priced.lineGross,
          lineTotal: priced.lineTotal,
          note: lineIndex === 0 && random.next() < 0.2 ? 'catatan uji' : null,
        }
      })

      const nonCashRatio = 0.3 + random.next() * 0.4
      const split = random.next() < 0.3
      const nonCashAmount = split ? Math.max(1, Math.floor(pricing.total * nonCashRatio)) : 0
      const cashAmount = pricing.total - nonCashAmount
      const extraCash = randInt(random, 0, 5_000)
      const payments =
        nonCashAmount > 0
          ? [
              { method: 'qris' as const, amount: nonCashAmount, tendered: nonCashAmount },
              { method: 'cash' as const, amount: cashAmount, tendered: cashAmount + extraCash },
            ]
          : [{ method: 'cash' as const, amount: cashAmount, tendered: cashAmount + extraCash }]

      await createSale(database, {
        id: `01900000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
        businessId: DEMO_BUSINESS_ID,
        outletId: DEMO_OUTLET_ID,
        deviceId: DEMO_DEVICE_ID,
        shiftId: null,
        cashierId: DEMO_USER_ID,
        number: `TKO-261208-KSR1-${String(index + 1).padStart(4, '0')}`,
        clientCreatedAt: 1_800_000_100_000 + index * 1_000,
        subtotal: pricing.grossSubtotal,
        itemDiscountTotal: pricing.itemDiscountTotal,
        orderDiscountTotal: pricing.orderDiscountTotal,
        taxTotal: pricing.taxTotal,
        serviceCharge: pricing.serviceCharge,
        rounding: pricing.rounding,
        total: pricing.total,
        items: saleItems,
        payments,
      })

      const detail = await getOrderDetail(
        database,
        `01900000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
      )
      if (!detail) throw new Error('Order detail missing')

      expect(detail.total).toBe(pricing.total)
      expect(detail.subtotal).toBe(pricing.grossSubtotal)
      expect(detail.items.reduce((sum, item) => sum + item.lineSubtotal, 0)).toBe(detail.subtotal)
      expect(detail.items.reduce((sum, item) => sum + item.discountAmount, 0)).toBe(
        detail.itemDiscountTotal,
      )
      expect(detail.payments.reduce((sum, payment) => sum + payment.amount, 0)).toBe(detail.total)
      expect(
        detail.payments.reduce((sum, payment) => sum + payment.tendered, 0) - detail.total,
      ).toBe(detail.changeDue)

      const receipt = receiptFromDetail(detail)
      for (const paper of [58, 80] as const) {
        const text = renderReceiptText(receipt, paper)
        expect(totalLine(text)).toContain(formatRupiah(detail.total))
      }
      receiptsChecked += 1
    }

    expect(receiptsChecked).toBe(TOTAL_TRANSACTIONS)
  }, 60_000)
})
