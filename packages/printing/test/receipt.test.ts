import { describe, expect, it } from 'vitest'
import { encodeDrawerKick, encodeEscPos, toHex } from '../src/escpos.ts'
import { formatQty, formatRupiah } from '../src/format.ts'
import { renderReceiptLines, renderReceiptText } from '../src/layout.ts'
import type { ReceiptDocument } from '../src/receipt.ts'

const createdAt = Date.UTC(2026, 11, 7, 7, 18)

function fixture(overrides: Partial<ReceiptDocument> = {}): ReceiptDocument {
  return {
    store: {
      name: 'Toko Contoh',
      address: 'Jl. Melati No. 12',
      phone: '0812-3456-7890',
    },
    meta: {
      number: 'TKO-261207-KSR1-0001',
      createdAt,
      cashier: 'Rina',
      device: 'KSR1',
    },
    items: [
      {
        id: 'item-1',
        name: 'Indomie Goreng',
        qty: 2,
        unitPrice: 3_500,
        lineSubtotal: 7_000,
      },
      {
        id: 'item-2',
        name: 'Gula Pasir 1 kg',
        qty: 1,
        unitPrice: 17_000,
        lineSubtotal: 17_000,
        discountAmount: 1_700,
        note: 'bungkus terpisah',
      },
    ],
    totals: {
      subtotal: 24_000,
      itemDiscountTotal: 1_700,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 22_300,
    },
    payments: [{ id: 'pay-1', method: 'Tunai', tendered: 25_000 }],
    changeDue: 2_700,
    footer: ['Terima kasih', 'Barang yang sudah dibeli tidak dapat ditukar tanpa struk.'],
    ...overrides,
  }
}

describe('format', () => {
  it('formats rupiah without non-breaking spaces', () => {
    expect(formatRupiah(0)).toBe('Rp 0')
    expect(formatRupiah(1_700)).toBe('Rp 1.700')
    expect(formatRupiah(-2_500)).toBe('-Rp 2.500')
    expect(formatRupiah(1_234_567)).toBe('Rp 1.234.567')
  })

  it('rejects non-integer money', () => {
    expect(() => formatRupiah(1.5)).toThrow()
  })

  it('formats quantities with comma decimals', () => {
    expect(formatQty(2)).toBe('2')
    expect(formatQty(1.5)).toBe('1,5')
    expect(formatQty(0.25)).toBe('0,25')
  })
})

describe('layout 58mm', () => {
  it('stays within 32 characters and contains receipt sections', () => {
    const lines = renderReceiptLines(fixture(), 58)
    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(32)
    }

    const text = renderReceiptText(fixture(), 58)
    expect(text).toContain('Toko Contoh')
    expect(text).toContain('No. struk')
    expect(text).toContain('07 Des 2026, 14.18')
    expect(text).toContain('Diskon item')
    expect(text).toContain('* bungkus terpisah')
    expect(text).toContain('TOTAL')
    expect(text).toContain('Kembalian')
  })

  it('matches the golden text snapshot', () => {
    expect(renderReceiptText(fixture(), 58)).toMatchSnapshot()
  })

  it('wraps long product names without breaking the width', () => {
    const doc = fixture({
      items: [
        {
          id: 'item-1',
          name: 'Minyak Goreng Kemasan Pouch Ukuran Dua Liter',
          qty: 1,
          unitPrice: 35_000,
          lineSubtotal: 35_000,
        },
      ],
    })
    const lines = renderReceiptLines(doc, 58)
    expect(lines.some((line) => line.text === 'Minyak Goreng Kemasan Pouch')).toBe(true)
    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(32)
    }
  })
})

describe('layout 80mm', () => {
  it('uses 48 characters', () => {
    const lines = renderReceiptLines(fixture(), 80)
    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(48)
    }
    expect(renderReceiptText(fixture(), 80)).toContain('Toko Contoh')
  })
})

describe('status and copies', () => {
  it('prints void and refund banners', () => {
    expect(renderReceiptText(fixture({ status: 'voided' }), 58)).toContain(
      '*** TRANSAKSI DIBATALKAN ***',
    )
    expect(renderReceiptText(fixture({ status: 'refund' }), 58)).toContain('*** REFUND ***')
  })

  it('prints a copy label', () => {
    expect(renderReceiptText(fixture({ copyLabel: 'SALINAN' }), 58)).toContain('SALINAN')
  })

  it('prints payment references', () => {
    const doc = fixture({
      payments: [{ id: 'pay-2', method: 'QRIS', tendered: 22_300, reference: 'QR-12345' }],
      changeDue: 0,
    })
    expect(renderReceiptText(doc, 58)).toContain('Ref: QR-12345')
  })
})

describe('escpos encoder', () => {
  it('initializes, selects CP850, and cuts the paper', () => {
    const bytes = encodeEscPos(fixture(), { paper: 58 })
    expect(Array.from(bytes.slice(0, 5))).toEqual([0x1b, 0x40, 0x1b, 0x74, 0x02])
    expect(Array.from(bytes.slice(-3))).toEqual([0x1d, 0x56, 0x01])
  })

  it('uses a cut command without a printable B byte', () => {
    const bytes = encodeEscPos(fixture(), { paper: 58, feedLines: 0 })
    const cut = Array.from(bytes.slice(-3))
    expect(cut).toEqual([0x1d, 0x56, 0x01])
    expect(cut).not.toContain(0x42)
  })

  it('toggles bold around the total', () => {
    const hex = toHex(encodeEscPos(fixture(), { paper: 58 }))
    expect(hex).toContain('1b 45 01')
    expect(hex).toContain('1b 45 00')
  })

  it('sends the cash drawer pulse when requested', () => {
    const hex = toHex(encodeEscPos(fixture(), { paper: 58, drawerKick: true }))
    expect(hex).toContain('1b 70 00 19 fa')
  })

  it('exposes the drawer pulse command for the settings page', () => {
    expect(toHex(encodeDrawerKick())).toBe('1b 70 00 19 fa')
  })

  it('prints copies with a SALINAN label and one cut per copy', () => {
    const bytes = encodeEscPos(fixture(), { paper: 58, copies: 2 })
    const hex = toHex(bytes)
    const cutCount = hex.split('1d 56 01').length - 1
    expect(cutCount).toBe(2)
    expect(hex).toContain('53 41 4c 49 4e 41 4e')
  })

  it('falls back to ASCII for unsupported glyphs', () => {
    const doc = fixture({
      items: [
        {
          id: 'item-1',
          name: 'Kopi — Spesial…',
          qty: 1,
          unitPrice: 10_000,
          lineSubtotal: 10_000,
        },
      ],
    })
    const text = renderReceiptText(doc, 58)
    expect(text).toContain('Kopi - Spesial...')
    const hex = toHex(encodeEscPos(doc, { paper: 58 }))
    expect(hex).not.toContain('3f 3f')
  })
})
