import { describe, expect, it } from 'vitest'
import { closeShift, expectedCash } from '../src/shift.ts'

describe('shift cash', () => {
  it('adds sales and subtracts refunds, payouts, and drops', () => {
    expect(
      expectedCash({
        openingFloat: 200_000,
        cashSales: 850_000,
        cashRefunds: 50_000,
        cashIn: 100_000,
        cashOut: 30_000,
        drops: 400_000,
      }),
    ).toBe(670_000)
  })

  it('treats optional fields as zero', () => {
    expect(expectedCash({ openingFloat: 100_000, cashSales: 25_000 })).toBe(125_000)
  })

  it('reports balanced, over, and short', () => {
    expect(closeShift(670_000, 670_000)).toMatchObject({ difference: 0, status: 'balanced' })
    expect(closeShift(670_000, 675_000)).toMatchObject({ difference: 5_000, status: 'over' })
    expect(closeShift(670_000, 650_000)).toMatchObject({ difference: -20_000, status: 'short' })
  })

  it('rejects non-integer amounts', () => {
    expect(() => expectedCash({ openingFloat: 10.5, cashSales: 0 })).toThrow()
    expect(() => closeShift(10, 9.5)).toThrow()
  })
})
