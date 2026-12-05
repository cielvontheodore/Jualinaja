export interface OrderNumberInput {
  readonly outletCode: string
  readonly deviceCode: string
  readonly date: Date
  readonly timeZone?: string
  readonly counter: number
}

function normalizeCode(value: string, label: string): string {
  const code = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  if (code.length === 0 || code.length > 6) {
    throw new Error(`${label} must be 1-6 letters or digits, got "${value}"`)
  }
  return code
}

function dateParts(date: Date, timeZone: string): { yy: string; mm: string; dd: string } {
  if (Number.isNaN(date.getTime())) throw new Error('date is invalid')

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = formatter.formatToParts(date)
  const read = (type: 'year' | 'month' | 'day'): string => {
    const part = parts.find((item) => item.type === type)?.value
    if (!part) throw new Error(`Cannot format ${type} for ${timeZone}`)
    return part
  }

  return { yy: read('year'), mm: read('month'), dd: read('day') }
}

/** Nomor transaksi: {outlet}-{yyMMdd}-{device}-{counter}. Unik per device per hari. */
export function formatOrderNumber(input: OrderNumberInput): string {
  if (!Number.isSafeInteger(input.counter) || input.counter < 1) {
    throw new Error(`counter must be a positive integer, got ${input.counter}`)
  }

  const outlet = normalizeCode(input.outletCode, 'outletCode')
  const device = normalizeCode(input.deviceCode, 'deviceCode')
  const { yy, mm, dd } = dateParts(input.date, input.timeZone ?? 'Asia/Jakarta')

  return `${outlet}-${yy}${mm}${dd}-${device}-${String(input.counter).padStart(4, '0')}`
}
