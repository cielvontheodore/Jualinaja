import { describe, expect, it } from 'vitest'
import { formatOrderNumber } from '../src/order-number.ts'
import { isUuidV7, uuidv7 } from '../src/uuid.ts'

describe('formatOrderNumber', () => {
  it('uses the outlet timezone for the date', () => {
    const date = new Date('2026-12-04T18:30:00.000Z')
    expect(
      formatOrderNumber({
        outletCode: 'tko',
        deviceCode: 'ksr1',
        date,
        timeZone: 'Asia/Jakarta',
        counter: 7,
      }),
    ).toBe('TKO-261205-KSR1-0007')
  })

  it('pads counters and allows more than four digits', () => {
    const input = {
      outletCode: 'A',
      deviceCode: 'B',
      date: new Date('2026-01-02T03:00:00.000Z'),
      timeZone: 'UTC',
    }
    expect(formatOrderNumber({ ...input, counter: 1 })).toBe('A-260102-B-0001')
    expect(formatOrderNumber({ ...input, counter: 12_345 })).toBe('A-260102-B-12345')
  })

  it('rejects invalid codes, counters, and dates', () => {
    const base = {
      outletCode: 'A',
      deviceCode: 'B',
      date: new Date('2026-01-02T03:00:00.000Z'),
      counter: 1,
    }
    expect(() => formatOrderNumber({ ...base, outletCode: '' })).toThrow()
    expect(() => formatOrderNumber({ ...base, deviceCode: 'TOO-LONG' })).toThrow()
    expect(() => formatOrderNumber({ ...base, counter: 0 })).toThrow()
    expect(() => formatOrderNumber({ ...base, date: new Date('nope') })).toThrow()
  })
})

describe('uuidv7', () => {
  it('produces a valid, sortable UUIDv7', () => {
    const first = uuidv7(1_800_000_000_000)
    const second = uuidv7(1_800_000_000_001)
    expect(isUuidV7(first)).toBe(true)
    expect(isUuidV7(second)).toBe(true)
    expect(first < second).toBe(true)
    expect(first).not.toBe(second)
  })

  it('rejects invalid timestamps', () => {
    expect(() => uuidv7(-1)).toThrow()
    expect(() => uuidv7(1.5)).toThrow()
  })
})
