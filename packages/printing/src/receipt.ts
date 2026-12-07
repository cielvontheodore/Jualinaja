/** Model struk netral yang dipakai renderer HTML maupun ESC/POS. */
export type PaperWidth = 58 | 80

export type ReceiptStatus = 'normal' | 'voided' | 'refund'

export interface ReceiptStore {
  readonly name: string
  readonly address?: string | null
  readonly phone?: string | null
}

export interface ReceiptMeta {
  readonly number: string
  readonly createdAt: number
  readonly cashier: string
  readonly device?: string | null
  readonly timeZone?: string
}

export interface ReceiptItem {
  readonly id: string
  readonly name: string
  readonly qty: number
  readonly unitPrice: number
  readonly lineSubtotal: number
  readonly discountAmount?: number
  readonly note?: string | null
}

export interface ReceiptTotals {
  readonly subtotal: number
  readonly itemDiscountTotal: number
  readonly orderDiscountTotal: number
  readonly taxTotal: number
  readonly serviceCharge: number
  readonly rounding: number
  readonly total: number
}

export interface ReceiptPayment {
  readonly id: string
  readonly method: string
  readonly tendered: number
  readonly reference?: string | null
}

export interface ReceiptDocument {
  readonly store: ReceiptStore
  readonly meta: ReceiptMeta
  readonly items: readonly ReceiptItem[]
  readonly totals: ReceiptTotals
  readonly payments: readonly ReceiptPayment[]
  readonly changeDue: number
  readonly status?: ReceiptStatus
  /** Label tambahan di atas struk, misalnya "SALINAN". */
  readonly copyLabel?: string | null
  readonly footer?: readonly string[]
}

/** Lebar karakter font A standar untuk printer thermal. */
export const PAPER_WIDTH_CHARS: Readonly<Record<PaperWidth, number>> = {
  58: 32,
  80: 48,
}

export type Align = 'left' | 'center' | 'right'

export interface ReceiptLine {
  readonly text: string
  readonly align?: Align
  readonly bold?: boolean
}

export function paperWidthChars(width: PaperWidth): number {
  return PAPER_WIDTH_CHARS[width]
}
