import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allocate, percentOf, roundHalfUp, roundToNearest } from '../src/money.ts'
import { priceOrder } from '../src/pricing.ts'

describe('money', () => {
  it('rounds half up and stays symmetric for negatives', () => {
    expect(roundHalfUp(2.5)).toBe(3)
    expect(roundHalfUp(2.49)).toBe(2)
    expect(roundHalfUp(-2.5)).toBe(-3)
    expect(roundHalfUp(-2.49)).toBe(-2)
  })

  it('converts basis points', () => {
    expect(percentOf(25_000, 1_100)).toBe(2_750)
    expect(percentOf(45_000, 1_100)).toBe(4_950)
  })

  it('rounds to the nearest step', () => {
    expect(roundToNearest(47_250, 100)).toBe(47_300)
    expect(roundToNearest(52_448, 100)).toBe(52_400)
    expect(roundToNearest(47_250, 0)).toBe(47_250)
  })

  it('allocates with largest remainder and sums exactly', () => {
    expect(allocate(1_000, [1, 1, 1])).toEqual([334, 333, 333])
    expect(allocate(100, [0, 1])).toEqual([0, 100])
    expect(allocate(0, [10, 20])).toEqual([0, 0])
    expect(allocate(6_000, [10_000, 20_000, 30_000])).toEqual([1_000, 2_000, 3_000])
  })

  it('never loses a rupiah when allocating', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 1, maxLength: 20 }),
        fc.integer({ min: 0, max: 100_000 }),
        (weights, amount) => {
          const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
          fc.pre(totalWeight > 0 || amount === 0)

          const shares = allocate(amount, weights)
          expect(shares.reduce((sum, share) => sum + share, 0)).toBe(amount)
          expect(shares.every((share) => Number.isInteger(share) && share >= 0)).toBe(true)

          if (totalWeight === 0) return
          weights.forEach((weight, index) => {
            const raw = (amount * weight) / totalWeight
            const share = shares[index] ?? 0
            expect(share === Math.floor(raw) || share === Math.ceil(raw)).toBe(true)
          })
        },
      ),
    )
  })
})

describe('priceOrder', () => {
  it('handles inclusive tax, order discount, service charge, and rounding', () => {
    const result = priceOrder({
      lines: [{ id: 'nasi', unitPrice: 25_000, qty: 2, tax: { bps: 1_100, inclusive: true } }],
      orderDiscount: { kind: 'percent', bps: 1_000 },
      serviceChargeBps: 500,
      roundingTo: 100,
    })

    expect(result.grossSubtotal).toBe(50_000)
    expect(result.netSubtotal).toBe(50_000)
    expect(result.orderDiscountTotal).toBe(5_000)
    expect(result.serviceCharge).toBe(2_250)
    expect(result.taxInclusiveTotal).toBe(4_459)
    expect(result.taxExclusiveTotal).toBe(0)
    expect(result.total).toBe(47_300)
    expect(result.rounding).toBe(50)
    expect(result.lines[0]?.taxableBase).toBe(45_000)
    expect(result.lines[0]?.lineTotal).toBe(45_000)
  })

  it('handles exclusive tax and taxable service charge', () => {
    const result = priceOrder({
      lines: [{ id: 'kopi', unitPrice: 45_000, qty: 1, tax: { bps: 1_100, inclusive: false } }],
      serviceChargeBps: 500,
      serviceChargeTaxable: true,
      roundingTo: 100,
    })

    expect(result.serviceCharge).toBe(2_250)
    expect(result.lines[0]?.serviceChargeShare).toBe(2_250)
    expect(result.taxExclusiveTotal).toBe(5_198)
    expect(result.taxInclusiveTotal).toBe(0)
    expect(result.total).toBe(52_400)
    expect(result.rounding).toBe(-48)
    expect(result.lines[0]?.lineTotal).toBe(50_198)
  })

  it('allocates an order discount across lines exactly', () => {
    const result = priceOrder({
      lines: [
        { id: 'a', unitPrice: 10_000, qty: 1 },
        { id: 'b', unitPrice: 20_000, qty: 1 },
        { id: 'c', unitPrice: 30_000, qty: 1 },
      ],
      orderDiscount: { kind: 'amount', amount: 6_000 },
    })

    expect(result.orderDiscountTotal).toBe(6_000)
    expect(result.lines.map((line) => line.orderDiscountShare)).toEqual([1_000, 2_000, 3_000])
    expect(result.total).toBe(54_000)
  })

  it('caps discounts at the line and order value', () => {
    const result = priceOrder({
      lines: [{ id: 'a', unitPrice: 10_000, qty: 1, discount: { kind: 'amount', amount: 99_000 } }],
      orderDiscount: { kind: 'amount', amount: 99_000 },
    })

    expect(result.itemDiscountTotal).toBe(10_000)
    expect(result.orderDiscountTotal).toBe(0)
    expect(result.total).toBe(0)
  })

  it('keeps totals consistent with the documented formula', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.uuid(),
            unitPrice: fc.integer({ min: 0, max: 1_000_000 }),
            qty: fc.integer({ min: 1, max: 20 }),
            inclusive: fc.boolean(),
            taxBps: fc.integer({ min: 0, max: 2_000 }),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.boolean(),
        fc.constantFrom(0, 100, 500, 1_000),
        (rawLines, discountBps, serviceBps, serviceTaxable, roundingTo) => {
          const result = priceOrder({
            lines: rawLines.map((line) => ({
              id: line.id,
              unitPrice: line.unitPrice,
              qty: line.qty,
              tax: { bps: line.taxBps, inclusive: line.inclusive },
            })),
            orderDiscount: { kind: 'percent', bps: discountBps },
            serviceChargeBps: serviceBps,
            serviceChargeTaxable: serviceTaxable,
            roundingTo,
          })

          const sharesTotal = result.lines.reduce((sum, line) => sum + line.orderDiscountShare, 0)
          expect(sharesTotal).toBe(result.orderDiscountTotal)
          expect(result.total).toBe(
            result.netSubtotal -
              result.orderDiscountTotal +
              result.serviceCharge +
              result.taxExclusiveTotal +
              result.rounding,
          )
          expect(result.total % (roundingTo || 1)).toBe(0)
          expect(result.total).toBeGreaterThanOrEqual(0)
        },
      ),
    )
  })

  it('rejects invalid money input', () => {
    expect(() => priceOrder({ lines: [{ id: 'a', unitPrice: 10.5, qty: 1 }] })).toThrow()
    expect(() => priceOrder({ lines: [{ id: 'a', unitPrice: 10_000, qty: 0 }] })).toThrow()
    expect(() =>
      priceOrder({ lines: [{ id: 'a', unitPrice: 10_000, qty: 1 }], serviceChargeBps: 20_000 }),
    ).toThrow()
  })
})

describe('price tiers', () => {
  const tiers = [{ minQty: 3, totalPrice: 100_000 }]

  it('applies bundle price and leaves the remainder at normal price', () => {
    const cases = [
      { qty: 1, total: 35_000, discount: 0 },
      { qty: 2, total: 70_000, discount: 0 },
      { qty: 3, total: 100_000, discount: 5_000 },
      { qty: 4, total: 135_000, discount: 5_000 },
      { qty: 6, total: 200_000, discount: 10_000 },
    ]

    for (const testCase of cases) {
      const pricing = priceOrder({
        lines: [{ id: 'a', unitPrice: 35_000, qty: testCase.qty, priceTiers: tiers }],
      })
      expect(pricing.lines[0]?.tierDiscount).toBe(testCase.discount)
      expect(pricing.total).toBe(testCase.total)
    }
  })

  it('uses the cheapest combination across multiple tiers', () => {
    const pricing = priceOrder({
      lines: [
        {
          id: 'a',
          unitPrice: 35_000,
          qty: 6,
          priceTiers: [
            { minQty: 3, totalPrice: 100_000 },
            { minQty: 5, totalPrice: 160_000 },
          ],
        },
      ],
    })
    expect(pricing.total).toBe(195_000)
  })

  it('applies manual discount after the tier discount', () => {
    const pricing = priceOrder({
      lines: [
        {
          id: 'a',
          unitPrice: 35_000,
          qty: 3,
          priceTiers: tiers,
          discount: { kind: 'percent', bps: 1_000 },
        },
      ],
    })
    expect(pricing.lines[0]?.tierDiscount).toBe(5_000)
    expect(pricing.itemDiscountTotal).toBe(15_000)
    expect(pricing.total).toBe(90_000)
  })

  it('does not apply tiers to fractional quantity', () => {
    const pricing = priceOrder({
      lines: [{ id: 'a', unitPrice: 35_000, qty: 3.5, priceTiers: tiers }],
    })
    expect(pricing.lines[0]?.tierDiscount).toBe(0)
  })
})
