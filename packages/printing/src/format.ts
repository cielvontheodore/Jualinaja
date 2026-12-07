/** Normalisasi karakter tipografi ke bentuk ASCII yang didukung printer. */
export function normalizePrintableText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
}

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>()

function dateTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = dateTimeFormatters.get(timeZone)
  if (cached) return cached
  const formatter = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  })
  dateTimeFormatters.set(timeZone, formatter)
  return formatter
}

/** Format rupiah ASCII agar aman untuk semua code page printer. */
export function formatRupiah(amount: number): string {
  if (!Number.isSafeInteger(amount)) {
    throw new Error(`amount must be a safe integer in rupiah, got ${amount}`)
  }
  const sign = amount < 0 ? '-' : ''
  const digits = String(Math.abs(amount))
  let grouped = ''
  for (let index = digits.length; index > 0; index -= 3) {
    const part = digits.slice(Math.max(0, index - 3), index)
    grouped = grouped.length === 0 ? part : `${part}.${grouped}`
  }
  return `${sign}Rp ${grouped}`
}

/** Format qty dengan koma desimal, maksimal 3 angka di belakang koma. */
export function formatQty(qty: number): string {
  if (!Number.isFinite(qty)) {
    throw new Error(`qty must be finite, got ${qty}`)
  }
  if (Number.isInteger(qty)) return String(qty)
  const rounded = Math.round(qty * 1000) / 1000
  return String(rounded).replace('.', ',')
}

export function formatDateTime(epochMs: number, timeZone = 'Asia/Jakarta'): string {
  const text = dateTimeFormatter(timeZone).format(new Date(epochMs))
  return text.replace(/\u00a0/g, ' ')
}
