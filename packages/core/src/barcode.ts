const EAN13_DATA_LENGTH = 12

function assertDigits(value: string, length: number, label: string): void {
  if (value.length !== length || !/^\d+$/.test(value)) {
    throw new Error(`${label} must be ${length} digits, got ${value}`)
  }
}

/** Check digit EAN-13 dari 12 digit pertama. */
export function ean13CheckDigit(first12: string): number {
  assertDigits(first12, EAN13_DATA_LENGTH, 'EAN-13 data')
  let sum = 0
  for (let index = 0; index < first12.length; index += 1) {
    const digit = Number(first12[index])
    sum += index % 2 === 0 ? digit : digit * 3
  }
  return (10 - (sum % 10)) % 10
}

/** Tambahkan check digit ke 12 digit data. */
export function withEan13CheckDigit(first12: string): string {
  return `${first12}${ean13CheckDigit(first12)}`
}

export function isValidEan13(value: string): boolean {
  if (value.length !== 13 || !/^\d+$/.test(value)) return false
  return withEan13CheckDigit(value.slice(0, 12)) === value
}
