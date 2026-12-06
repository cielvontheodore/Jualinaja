import type { CartState } from '@jualinaja/core'
import { SESSION } from './session'

export interface HeldCart {
  readonly id: string
  readonly label: string
  readonly createdAt: number
  readonly cart: CartState
}

const STORAGE_KEY = `jualinaja:held:${SESSION.businessId}:${SESSION.outletId}:${SESSION.deviceId}`

function isHeldCart(value: unknown): value is HeldCart {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<HeldCart>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.label === 'string' &&
    typeof candidate.createdAt === 'number' &&
    typeof candidate.cart === 'object' &&
    candidate.cart !== null &&
    Array.isArray(candidate.cart.lines)
  )
}

/**
 * Pesanan ditahan disimpan di localStorage, bukan database: belum ada
 * transaksi sampai kasir menekan bayar. Kunci per outlet dan perangkat.
 */
export function loadHeldCarts(): HeldCart[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isHeldCart) : []
  } catch {
    return []
  }
}

export function saveHeldCarts(held: readonly HeldCart[]): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(held))
  } catch {
    // Penyimpanan penuh atau diblokir: keranjang aktif tetap aman.
  }
}

export function heldCartLabel(cart: CartState): string {
  const first = cart.lines[0]
  if (!first) return 'Pesanan'
  const rest = cart.lines.length - 1
  return rest > 0 ? `${first.name} +${rest} lainnya` : first.name
}
