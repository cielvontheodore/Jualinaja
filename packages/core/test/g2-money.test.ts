import { describe, expect, it } from 'vitest'
import { percentOf, roundToNearest } from '../src/money.ts'
import { summarizeTenders, type Tender } from '../src/payment.ts'
import {
  type CartLineInput,
  type OrderPricingInput,
  priceOrder,
  type TaxRate,
} from '../src/pricing.ts'

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message)
}

function assertMoney(value: number, label: string): void {
  assert(Number.isSafeInteger(value) && value >= 0, `${label} bukan integer rupiah valid: ${value}`)
}

interface GoldenCase {
  readonly name: string
  readonly input: OrderPricingInput
  readonly expected: {
    readonly subtotal: number
    readonly itemDiscountTotal: number
    readonly orderDiscountTotal: number
    readonly taxTotal: number
    readonly serviceCharge: number
    readonly rounding: number
    readonly total: number
  }
}

const EXCLUSIVE_11: TaxRate = { bps: 1_100, inclusive: false }
const INCLUSIVE_11: TaxRate = { bps: 1_100, inclusive: true }

const goldenCases: readonly GoldenCase[] = [
  {
    name: 'tanpa diskon',
    input: { lines: [{ id: 'a', unitPrice: 10_000, qty: 2 }] },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 20_000,
    },
  },
  {
    name: 'diskon item persen 10%',
    input: {
      lines: [{ id: 'a', unitPrice: 10_000, qty: 2, discount: { kind: 'percent', bps: 1_000 } }],
    },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 2_000,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 18_000,
    },
  },
  {
    name: 'diskon item nominal',
    input: {
      lines: [{ id: 'a', unitPrice: 10_000, qty: 2, discount: { kind: 'amount', amount: 1_500 } }],
    },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 1_500,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 18_500,
    },
  },
  {
    name: 'diskon pesanan persen 10%',
    input: {
      lines: [
        { id: 'a', unitPrice: 10_000, qty: 1 },
        { id: 'b', unitPrice: 5_000, qty: 1 },
      ],
      orderDiscount: { kind: 'percent', bps: 1_000 },
    },
    expected: {
      subtotal: 15_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 1_500,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 13_500,
    },
  },
  {
    name: 'diskon pesanan nominal',
    input: {
      lines: [
        { id: 'a', unitPrice: 10_000, qty: 1 },
        { id: 'b', unitPrice: 5_000, qty: 1 },
      ],
      orderDiscount: { kind: 'amount', amount: 3_000 },
    },
    expected: {
      subtotal: 15_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 3_000,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 12_000,
    },
  },
  {
    name: 'pajak eksklusif 11%',
    input: { lines: [{ id: 'a', unitPrice: 10_000, qty: 2, tax: EXCLUSIVE_11 }] },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 2_200,
      serviceCharge: 0,
      rounding: 0,
      total: 22_200,
    },
  },
  {
    name: 'pajak inklusif 11%',
    input: { lines: [{ id: 'a', unitPrice: 22_200, qty: 1, tax: INCLUSIVE_11 }] },
    expected: {
      subtotal: 22_200,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 2_200,
      serviceCharge: 0,
      rounding: 0,
      total: 22_200,
    },
  },
  {
    name: 'service charge 5%',
    input: { lines: [{ id: 'a', unitPrice: 10_000, qty: 2 }], serviceChargeBps: 500 },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 1_000,
      rounding: 0,
      total: 21_000,
    },
  },
  {
    name: 'service charge kena pajak',
    input: {
      lines: [{ id: 'a', unitPrice: 10_000, qty: 2, tax: EXCLUSIVE_11 }],
      serviceChargeBps: 500,
      serviceChargeTaxable: true,
    },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 2_310,
      serviceCharge: 1_000,
      rounding: 0,
      total: 23_310,
    },
  },
  {
    name: 'pembulatan ke 100',
    input: { lines: [{ id: 'a', unitPrice: 20_050, qty: 1 }], roundingTo: 100 },
    expected: {
      subtotal: 20_050,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 50,
      total: 20_100,
    },
  },
  {
    name: 'kombinasi diskon item, pesanan, dan pajak',
    input: {
      lines: [
        {
          id: 'a',
          unitPrice: 10_000,
          qty: 2,
          discount: { kind: 'percent', bps: 1_000 },
          tax: EXCLUSIVE_11,
        },
      ],
      orderDiscount: { kind: 'percent', bps: 1_000 },
    },
    expected: {
      subtotal: 20_000,
      itemDiscountTotal: 2_000,
      orderDiscountTotal: 1_800,
      taxTotal: 1_782,
      serviceCharge: 0,
      rounding: 0,
      total: 17_982,
    },
  },
  {
    name: 'pajak inklusif dengan diskon item',
    input: {
      lines: [
        {
          id: 'a',
          unitPrice: 22_200,
          qty: 1,
          discount: { kind: 'percent', bps: 1_000 },
          tax: INCLUSIVE_11,
        },
      ],
    },
    expected: {
      subtotal: 22_200,
      itemDiscountTotal: 2_220,
      orderDiscountTotal: 0,
      taxTotal: 1_980,
      serviceCharge: 0,
      rounding: 0,
      total: 19_980,
    },
  },
]

describe('G2 golden money scenarios', () => {
  for (const testCase of goldenCases) {
    it(testCase.name, () => {
      const pricing = priceOrder(testCase.input)
      expect({
        subtotal: pricing.grossSubtotal,
        itemDiscountTotal: pricing.itemDiscountTotal,
        orderDiscountTotal: pricing.orderDiscountTotal,
        taxTotal: pricing.taxTotal,
        serviceCharge: pricing.serviceCharge,
        rounding: pricing.rounding,
        total: pricing.total,
      }).toEqual(testCase.expected)
    })
  }
})

type DiscountMode = 'none' | 'itemPercent' | 'itemAmount' | 'orderPercent' | 'orderAmount'
type TaxMode = 'none' | 'exclusive' | 'inclusive'

const DISCOUNTS: readonly DiscountMode[] = [
  'none',
  'itemPercent',
  'itemAmount',
  'orderPercent',
  'orderAmount',
]
const TAXES: readonly TaxMode[] = ['none', 'exclusive', 'inclusive']
const SERVICES = [0, 500] as const
const ROUNDINGS = [0, 100, 500] as const
const SHAPES = ['single', 'multi'] as const

describe('G2 matrix invariants', () => {
  it('runs at least 100 unique money scenarios', () => {
    let scenarios = 0
    let goldenTenders = 0

    for (const discountMode of DISCOUNTS) {
      for (const taxMode of TAXES) {
        for (const serviceChargeBps of SERVICES) {
          for (const roundingTo of ROUNDINGS) {
            for (const shape of SHAPES) {
              scenarios += 1
              const label = `${discountMode}/${taxMode}/service-${serviceChargeBps}/round-${roundingTo}/${shape}`

              const tax: TaxRate | undefined =
                taxMode === 'none'
                  ? undefined
                  : taxMode === 'exclusive'
                    ? EXCLUSIVE_11
                    : INCLUSIVE_11

              const lines: CartLineInput[] =
                shape === 'single'
                  ? [{ id: 'a', unitPrice: 12_345, qty: 1, ...(tax ? { tax } : {}) }]
                  : [
                      { id: 'a', unitPrice: 12_345, qty: 2, ...(tax ? { tax } : {}) },
                      { id: 'b', unitPrice: 6_789, qty: 1, ...(tax ? { tax } : {}) },
                    ]

              let orderDiscount: OrderPricingInput['orderDiscount']
              if (discountMode === 'itemPercent') {
                lines[0] = {
                  ...(lines[0] as CartLineInput),
                  discount: { kind: 'percent', bps: 1_000 },
                }
              } else if (discountMode === 'itemAmount') {
                lines[0] = {
                  ...(lines[0] as CartLineInput),
                  discount: { kind: 'amount', amount: 1_500 },
                }
              } else if (discountMode === 'orderPercent') {
                orderDiscount = { kind: 'percent', bps: 1_000 }
              } else if (discountMode === 'orderAmount') {
                orderDiscount = { kind: 'amount', amount: 2_500 }
              }

              const pricing = priceOrder({
                lines,
                ...(orderDiscount ? { orderDiscount } : {}),
                serviceChargeBps,
                roundingTo,
              })

              assertMoney(pricing.grossSubtotal, `${label} subtotal`)
              assertMoney(pricing.itemDiscountTotal, `${label} itemDiscountTotal`)
              assertMoney(pricing.orderDiscountTotal, `${label} orderDiscountTotal`)
              assertMoney(pricing.taxTotal, `${label} taxTotal`)
              assertMoney(pricing.serviceCharge, `${label} serviceCharge`)
              assertMoney(pricing.total, `${label} total`)

              const lineGross = pricing.lines.reduce((sum, line) => sum + line.lineGross, 0)
              const lineDiscount = pricing.lines.reduce((sum, line) => sum + line.lineDiscount, 0)
              const lineNet = pricing.lines.reduce((sum, line) => sum + line.lineNet, 0)
              const orderShares = pricing.lines.reduce(
                (sum, line) => sum + line.orderDiscountShare,
                0,
              )
              const exclusiveTax = pricing.lines.reduce(
                (sum, line) => sum + (line.taxInclusive ? 0 : line.taxAmount),
                0,
              )

              assert(lineGross === pricing.grossSubtotal, `${label} subtotal tidak cocok`)
              assert(lineDiscount === pricing.itemDiscountTotal, `${label} diskon item tidak cocok`)
              assert(lineNet === pricing.netSubtotal, `${label} net tidak cocok`)
              assert(
                orderShares === pricing.orderDiscountTotal,
                `${label} alokasi diskon tidak pas`,
              )
              assert(
                pricing.serviceCharge ===
                  percentOf(pricing.netSubtotal - pricing.orderDiscountTotal, serviceChargeBps),
                `${label} service charge tidak cocok`,
              )
              assert(
                pricing.total ===
                  roundToNearest(
                    pricing.netSubtotal -
                      pricing.orderDiscountTotal +
                      pricing.serviceCharge +
                      exclusiveTax,
                    roundingTo,
                  ),
                `${label} total tidak cocok dengan urutan hitung`,
              )

              for (const line of pricing.lines) {
                assertMoney(line.lineTotal, `${label} lineTotal`)
                assert(line.lineDiscount <= line.lineGross, `${label} diskon melebihi bruto`)
              }

              const plans: readonly (readonly Tender[])[] = [
                [{ method: 'cash', amount: pricing.total, tendered: pricing.total }],
                [{ method: 'cash', amount: pricing.total, tendered: pricing.total + 5_000 }],
                [
                  { method: 'qris', amount: Math.floor(pricing.total * 0.4) },
                  {
                    method: 'cash',
                    amount: pricing.total - Math.floor(pricing.total * 0.4),
                    tendered: pricing.total - Math.floor(pricing.total * 0.4) + 2_000,
                  },
                ],
              ]
              const tenders = plans[scenarios % plans.length] as readonly Tender[]
              const summary = summarizeTenders(pricing.total, tenders)
              const expectedChange =
                tenders.reduce((sum, tender) => sum + (tender.tendered ?? tender.amount), 0) -
                pricing.total

              assert(summary.valid, `${label} tender tidak valid: ${summary.error}`)
              assert(summary.applied === pricing.total, `${label} tender tidak menutup total`)
              assert(summary.change === expectedChange, `${label} kembalian tidak cocok`)
              assert(summary.remaining === 0, `${label} masih ada sisa`)
              goldenTenders += 1
            }
          }
        }
      }
    }

    expect(scenarios).toBeGreaterThanOrEqual(100)
    expect(goldenTenders).toBe(scenarios)
  })
})
