import { describe, expect, it } from 'vitest'
import {
  addLine,
  type CartLine,
  cartItemCount,
  clearCart,
  emptyCart,
  priceCart,
  removeLine,
  setLineQty,
  setOrderDiscount,
} from '../src/cart.ts'

const beras: CartLine = {
  key: 'beras',
  productId: 'p1',
  name: 'Beras Premium 5 kg',
  unit: 'karung',
  unitPrice: 68_000,
  qty: 1,
}

const indomie: CartLine = {
  key: 'indomie',
  productId: 'p5',
  name: 'Indomie Goreng',
  unit: 'pcs',
  unitPrice: 3_200,
  qty: 3,
}

describe('cart', () => {
  it('adds and merges lines with the same key', () => {
    const cart = addLine(addLine(emptyCart, beras), { ...beras, qty: 2 })
    expect(cart.lines).toHaveLength(1)
    expect(cart.lines[0]?.qty).toBe(3)
    expect(cartItemCount(cart)).toBe(3)
  })

  it('keeps separate lines for different keys', () => {
    const cart = addLine(addLine(emptyCart, beras), indomie)
    expect(cart.lines).toHaveLength(2)
    expect(cartItemCount(cart)).toBe(4)
  })

  it('changes quantity and removes at zero', () => {
    const cart = addLine(emptyCart, indomie)
    expect(setLineQty(cart, 'indomie', 5).lines[0]?.qty).toBe(5)
    expect(setLineQty(cart, 'indomie', 0).lines).toHaveLength(0)
  })

  it('removes and clears lines', () => {
    const cart = addLine(addLine(emptyCart, beras), indomie)
    expect(removeLine(cart, 'beras').lines.map((line) => line.key)).toEqual(['indomie'])
    expect(clearCart(cart).lines).toHaveLength(0)
  })

  it('prices the cart with an order discount', () => {
    const cart = setOrderDiscount(addLine(addLine(emptyCart, beras), indomie), {
      kind: 'percent',
      bps: 1_000,
    })
    const pricing = priceCart(cart)
    expect(pricing.netSubtotal).toBe(77_600)
    expect(pricing.orderDiscountTotal).toBe(7_760)
    expect(pricing.total).toBe(69_840)
  })

  it('rejects invalid quantities and unknown keys', () => {
    expect(() => addLine(emptyCart, { ...beras, qty: 0 })).toThrow()
    expect(() => setLineQty(emptyCart, 'missing', 1)).toThrow()
    expect(() => addLine(emptyCart, { ...beras, qty: Number.NaN })).toThrow()
  })
})
