export type PaymentMethod = 'cash' | 'qris' | 'card' | 'transfer' | 'ewallet' | 'other'

export interface Tender {
  readonly method: PaymentMethod
  /** Nominal yang dialokasikan ke order. */
  readonly amount: number
  /** Uang tunai yang diterima; hanya untuk metode cash. Default sama dengan amount. */
  readonly tendered?: number
}

export interface TenderSummary {
  readonly total: number
  readonly applied: number
  readonly tendered: number
  readonly change: number
  readonly remaining: number
  readonly valid: boolean
  readonly error?:
    | 'empty'
    | 'invalid_amount'
    | 'insufficient'
    | 'non_cash_overpay'
    | 'cash_tendered_too_low'
}

function isNonNegativeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

/**
 * Hitung split tender. Kelebihan hanya boleh berasal dari tunai dan menjadi kembalian.
 * `applied` adalah nominal yang benar-benar masuk ke order.
 */
export function summarizeTenders(total: number, tenders: readonly Tender[]): TenderSummary {
  if (!isNonNegativeInteger(total)) {
    throw new Error(`total must be a non-negative integer, got ${total}`)
  }
  if (tenders.length === 0) {
    return {
      total,
      applied: 0,
      tendered: 0,
      change: 0,
      remaining: total,
      valid: false,
      error: 'empty',
    }
  }

  let applied = 0
  let tenderedTotal = 0
  let change = 0
  let cashApplied = 0

  for (const tender of tenders) {
    if (!isNonNegativeInteger(tender.amount) || tender.amount === 0) {
      return {
        total,
        applied,
        tendered: tenderedTotal,
        change,
        remaining: Math.max(0, total - applied),
        valid: false,
        error: 'invalid_amount',
      }
    }

    if (tender.method === 'cash') {
      const tendered = tender.tendered ?? tender.amount
      if (!isNonNegativeInteger(tendered)) {
        return {
          total,
          applied,
          tendered: tenderedTotal,
          change,
          remaining: Math.max(0, total - applied),
          valid: false,
          error: 'invalid_amount',
        }
      }
      if (tendered < tender.amount) {
        return {
          total,
          applied,
          tendered: tenderedTotal,
          change,
          remaining: Math.max(0, total - applied),
          valid: false,
          error: 'cash_tendered_too_low',
        }
      }
      applied += tender.amount
      tenderedTotal += tendered
      change += tendered - tender.amount
      cashApplied += tender.amount
      continue
    }

    if (tender.tendered !== undefined && tender.tendered !== tender.amount) {
      return {
        total,
        applied,
        tendered: tenderedTotal,
        change,
        remaining: Math.max(0, total - applied),
        valid: false,
        error: 'invalid_amount',
      }
    }

    applied += tender.amount
    tenderedTotal += tender.amount
  }

  if (applied < total) {
    return {
      total,
      applied,
      tendered: tenderedTotal,
      change,
      remaining: total - applied,
      valid: false,
      error: 'insufficient',
    }
  }

  const excess = applied - total
  if (excess > 0) {
    if (excess > cashApplied) {
      return {
        total,
        applied,
        tendered: tenderedTotal,
        change,
        remaining: 0,
        valid: false,
        error: 'non_cash_overpay',
      }
    }
    change += excess
  }

  return {
    total,
    applied: total,
    tendered: tenderedTotal,
    change,
    remaining: 0,
    valid: true,
  }
}

/** Kembalikan `applied` ke total dengan memotong kelebihan dari tunai. */
export function normalizeTenders(total: number, tenders: readonly Tender[]): Tender[] {
  const summary = summarizeTenders(total, tenders)
  if (!summary.valid) throw new Error(`Tenders are not valid: ${summary.error}`)

  const excess = tenders.reduce((sum, tender) => sum + tender.amount, 0) - total
  if (excess === 0) return [...tenders]

  let remainingExcess = excess
  return tenders.map((tender) => {
    if (tender.method !== 'cash' || remainingExcess === 0) return tender
    const cut = Math.min(tender.amount, remainingExcess)
    remainingExcess -= cut
    return { ...tender, amount: tender.amount - cut }
  })
}
