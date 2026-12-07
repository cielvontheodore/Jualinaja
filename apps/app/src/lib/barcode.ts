import { isValidEan13, withEan13CheckDigit } from '@jualinaja/core'

/** EAN-13 internal dengan prefix 200 agar tidak bentrok dengan GS1 resmi. */
export function generateInternalEan13(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  const digits = Array.from(bytes, (byte) => String(byte % 10)).join('')
  return withEan13CheckDigit(`200${digits}`)
}

export function barcodeFormat(value: string): 'EAN13' | 'CODE128' {
  return isValidEan13(value) ? 'EAN13' : 'CODE128'
}

export function barcodeError(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  if (trimmed.length > 48) {
    return 'Barcode terlalu panjang (maksimal 48 karakter).'
  }
  if (!/^[\x20-\x7E]+$/.test(trimmed)) {
    return 'Barcode hanya boleh huruf, angka, dan simbol standar.'
  }
  return null
}

/** Peringatan, bukan penghalang: barcode 13 digit yang bukan EAN-13 valid dicetak sebagai Code 128. */
export function barcodeWarning(value: string): string | null {
  const trimmed = value.trim()
  if (/^\d{13}$/.test(trimmed) && !isValidEan13(trimmed)) {
    return '13 digit ini bukan EAN-13 valid, label akan memakai Code 128.'
  }
  return null
}

export function existingBarcodes(
  products: ReadonlyArray<{
    readonly id?: string
    readonly barcode: string | null
    readonly variants: ReadonlyArray<{ readonly barcode: string | null }>
  }>,
  excludeProductId?: string,
): Set<string> {
  const values = new Set<string>()
  for (const product of products) {
    if (excludeProductId && product.id === excludeProductId) continue
    if (product.barcode) values.add(product.barcode)
    for (const variant of product.variants) {
      if (variant.barcode) values.add(variant.barcode)
    }
  }
  return values
}
