import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { normalizeTenders, summarizeTenders, type Tender } from '../src/payment.ts'

describe('summarizeTenders', () => {
  it('accepts exact cash', () => {
    const result = summarizeTenders(47_300, [{ method: 'cash', amount: 47_300 }])
    expect(result).toMatchObject({ applied: 47_300, change: 0, remaining: 0, valid: true })
  })

  it('returns change when cash is over tendered', () => {
    const result = summarizeTenders(47_300, [{ method: 'cash', amount: 47_300, tendered: 50_000 }])
    expect(result.change).toBe(2_700)
    expect(result.valid).toBe(true)
  })

  it('handles split tender with cash and QRIS', () => {
    const result = summarizeTenders(100_000, [
      { method: 'qris', amount: 60_000 },
      { method: 'cash', amount: 40_000, tendered: 50_000 },
    ])
    expect(result.applied).toBe(100_000)
    expect(result.change).toBe(10_000)
    expect(result.valid).toBe(true)
  })

  it('rejects insufficient payment', () => {
    const result = summarizeTenders(100_000, [{ method: 'cash', amount: 60_000 }])
    expect(result.valid).toBe(false)
    expect(result.error).toBe('insufficient')
    expect(result.remaining).toBe(40_000)
  })

  it('rejects non-cash overpayment', () => {
    const result = summarizeTenders(100_000, [{ method: 'qris', amount: 120_000 }])
    expect(result.valid).toBe(false)
    expect(result.error).toBe('non_cash_overpay')
  })

  it('allows cash to cover the excess of another method', () => {
    const result = summarizeTenders(100_000, [
      { method: 'qris', amount: 80_000 },
      { method: 'cash', amount: 30_000, tendered: 30_000 },
    ])
    expect(result.valid).toBe(true)
    expect(result.applied).toBe(100_000)
    expect(result.change).toBe(10_000)
  })

  it('rejects empty and invalid tenders', () => {
    expect(summarizeTenders(10_000, []).error).toBe('empty')
    expect(summarizeTenders(10_000, [{ method: 'cash', amount: 0 }]).error).toBe('invalid_amount')
    expect(
      summarizeTenders(10_000, [{ method: 'cash', amount: 10_000, tendered: 5_000 }]).error,
    ).toBe('cash_tendered_too_low')
  })

  it('normalizes excess away from cash lines', () => {
    const tenders: Tender[] = [
      { method: 'qris', amount: 60_000 },
      { method: 'cash', amount: 50_000, tendered: 50_000 },
    ]
    const normalized = normalizeTenders(100_000, tenders)
    expect(normalized.map((tender) => tender.amount)).toEqual([60_000, 40_000])
    expect(normalizeTenders(100_000, [{ method: 'cash', amount: 100_000 }])).toEqual([
      { method: 'cash', amount: 100_000 },
    ])
  })

  it('always returns exact change for a single cash tender', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        (total, extra) => {
          const tendered = total + extra
          const result = summarizeTenders(total, [{ method: 'cash', amount: total, tendered }])
          expect(result.valid).toBe(true)
          expect(result.change).toBe(extra)
          expect(result.remaining).toBe(0)
        },
      ),
    )
  })
})
