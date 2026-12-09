import {
  type Discount,
  type OrderPricing,
  type PriceTier,
  priceOrder,
  type TaxRate,
} from './pricing.ts'

export interface CartLine {
  /** Kunci unik baris; produk + varian + catatan yang sama digabung. */
  readonly key: string
  readonly productId: string
  readonly variantId?: string
  readonly name: string
  readonly sku?: string
  readonly unit: string
  readonly unitPrice: number
  readonly unitCost?: number
  readonly qty: number
  readonly discount?: Discount
  readonly tax?: TaxRate
  readonly priceTiers?: readonly PriceTier[]
  readonly note?: string
}

export interface CartState {
  readonly lines: readonly CartLine[]
  readonly orderDiscount?: Discount
  readonly serviceChargeBps?: number
  readonly serviceChargeTaxable?: boolean
  readonly roundingTo?: number
}

export const emptyCart: CartState = { lines: [] }

export const MAX_CART_LINES = 200

function assertQty(qty: number): void {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error(`qty must be a positive finite number, got ${qty}`)
  }
}

/** Tambah baris; baris dengan kunci sama digabung qty-nya. */
export function addLine(state: CartState, line: CartLine): CartState {
  assertQty(line.qty)
  const index = state.lines.findIndex((existing) => existing.key === line.key)

  if (index === -1) {
    if (state.lines.length >= MAX_CART_LINES) {
      throw new Error(`Cart cannot hold more than ${MAX_CART_LINES} lines`)
    }
    return { ...state, lines: [...state.lines, line] }
  }

  const existing = state.lines[index]
  if (!existing) throw new Error('Cart line disappeared while merging')
  const merged: CartLine = { ...existing, qty: existing.qty + line.qty }
  return {
    ...state,
    lines: state.lines.map((item, itemIndex) => (itemIndex === index ? merged : item)),
  }
}

/** Ubah qty baris. Qty 0 atau kurang menghapus baris. */
export function setLineQty(state: CartState, key: string, qty: number): CartState {
  if (!Number.isFinite(qty)) {
    throw new Error(`qty must be finite, got ${qty}`)
  }
  if (qty <= 0) return removeLine(state, key)

  const index = state.lines.findIndex((line) => line.key === key)
  if (index === -1) throw new Error(`Cart line not found: ${key}`)

  return {
    ...state,
    lines: state.lines.map((line, itemIndex) => (itemIndex === index ? { ...line, qty } : line)),
  }
}

export function updateLine(
  state: CartState,
  key: string,
  patch: Partial<Omit<CartLine, 'key' | 'productId' | 'variantId'>>,
): CartState {
  const index = state.lines.findIndex((line) => line.key === key)
  if (index === -1) throw new Error(`Cart line not found: ${key}`)

  return {
    ...state,
    lines: state.lines.map((line, itemIndex) =>
      itemIndex === index ? { ...line, ...patch } : line,
    ),
  }
}

export function removeLine(state: CartState, key: string): CartState {
  return { ...state, lines: state.lines.filter((line) => line.key !== key) }
}

export function clearCart(state: CartState): CartState {
  return { ...state, lines: [] }
}

export function setOrderDiscount(state: CartState, discount: Discount | undefined): CartState {
  return { ...state, orderDiscount: discount }
}

export function cartItemCount(state: CartState): number {
  return state.lines.reduce((sum, line) => sum + line.qty, 0)
}

/** Hitung total keranjang memakai urutan yang sama dengan priceOrder. */
export function priceCart(state: CartState): OrderPricing {
  return priceOrder({
    lines: state.lines.map((line) => ({
      id: line.key,
      unitPrice: line.unitPrice,
      qty: line.qty,
      discount: line.discount,
      tax: line.tax,
      priceTiers: line.priceTiers,
    })),
    orderDiscount: state.orderDiscount,
    serviceChargeBps: state.serviceChargeBps,
    serviceChargeTaxable: state.serviceChargeTaxable,
    roundingTo: state.roundingTo,
  })
}
