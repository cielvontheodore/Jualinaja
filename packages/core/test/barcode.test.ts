import { describe, expect, it } from 'vitest'
import { ean13CheckDigit, isValidEan13, withEan13CheckDigit } from '../src/barcode.ts'

describe('ean13', () => {
  it('computes the check digit', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1)
    expect(ean13CheckDigit('200123456789')).toBe(3)
  })

  it('builds a valid EAN-13', () => {
    const value = withEan13CheckDigit('400638133393')
    expect(value).toBe('4006381333931')
    expect(isValidEan13(value)).toBe(true)
  })

  it('rejects invalid values', () => {
    expect(isValidEan13('4006381333932')).toBe(false)
    expect(isValidEan13('400638133393')).toBe(false)
    expect(isValidEan13('abcdefghijklm')).toBe(false)
  })

  it('rejects non-digit input when computing', () => {
    expect(() => ean13CheckDigit('123')).toThrow()
    expect(() => ean13CheckDigit('12345678901a')).toThrow()
  })
})
