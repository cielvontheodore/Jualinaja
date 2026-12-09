import {
  type CartState,
  cartItemCount,
  clearCart,
  type OrderPricing,
  removeLine,
  setLineQty,
} from '@jualinaja/core'
import { Minus, Pause, Plus, Trash2 } from 'lucide-react'
import { cn } from '../lib/cn'
import { formatQty, formatRupiah } from '../lib/format'

interface CartPanelProps {
  readonly cart: CartState
  readonly pricing: OrderPricing
  readonly hasShift: boolean
  readonly onChange: (cart: CartState) => void
  readonly onPay: () => void
  readonly onHold: () => void
  readonly onEditLineDiscount: (key: string) => void
  readonly onEditLineNote: (key: string) => void
  readonly onEditOrderDiscount: () => void
  readonly onAfterPay?: () => void
}

export function CartPanel({
  cart,
  pricing,
  hasShift,
  onChange,
  onPay,
  onHold,
  onEditLineDiscount,
  onEditLineNote,
  onEditOrderDiscount,
  onAfterPay,
}: CartPanelProps) {
  const itemCount = cartItemCount(cart)

  function changeQty(key: string, delta: number) {
    const line = cart.lines.find((item) => item.key === key)
    if (!line) return
    onChange(setLineQty(cart, key, line.qty + delta))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Pesanan</h2>
          <p className="text-xs text-muted tabular">
            {itemCount === 0 ? 'Belum ada item' : `${formatQty(itemCount)} item`}
          </p>
        </div>
        {itemCount > 0 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onHold}
              className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <Pause aria-hidden className="size-3.5" strokeWidth={1.75} />
              Tahan
            </button>
            <button
              type="button"
              onClick={() => onChange(clearCart(cart))}
              className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
              Kosongkan
            </button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {itemCount === 0 ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center py-10 text-center">
            <p className="text-sm font-medium text-muted">Keranjang kosong</p>
            <p className="mt-1 max-w-48 text-xs leading-5 text-faint">
              Pilih produk di sebelah kiri untuk mulai transaksi.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {cart.lines.map((line) => {
              const priced = pricing.lines.find((item) => item.id === line.key)
              return (
                <li key={line.key} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{line.name}</p>
                      <p className="text-xs text-muted tabular">
                        {formatRupiah(line.unitPrice)} · {line.unit}
                      </p>
                      {line.priceTiers && line.priceTiers.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-accent-strong tabular">
                          {line.priceTiers
                            .map((tier) => `${tier.minQty} = ${formatRupiah(tier.totalPrice)}`)
                            .join(' · ')}
                        </p>
                      )}
                      {line.note && (
                        <p className="mt-0.5 text-[11px] leading-4 text-muted">
                          Catatan: {line.note}
                        </p>
                      )}
                      {line.discount && (
                        <p className="text-[11px] font-medium text-accent-strong tabular">
                          Diskon −{formatRupiah(priced?.lineDiscount ?? 0)}
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 text-sm font-medium tabular">
                      {formatRupiah(priced?.lineTotal ?? line.unitPrice * line.qty)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-control border border-line">
                      <button
                        type="button"
                        aria-label={`Kurangi ${line.name}`}
                        onClick={() => changeQty(line.key, -1)}
                        className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        <Minus aria-hidden className="size-4" strokeWidth={1.75} />
                      </button>
                      <span className="w-9 text-center text-sm tabular">{formatQty(line.qty)}</span>
                      <button
                        type="button"
                        aria-label={`Tambah ${line.name}`}
                        onClick={() => changeQty(line.key, 1)}
                        className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        <Plus aria-hidden className="size-4" strokeWidth={1.75} />
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEditLineDiscount(line.key)}
                        className="rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        Diskon
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditLineNote(line.key)}
                        className="rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        Catatan
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(removeLine(cart, line.key))}
                        className="rounded-control px-2 py-1 text-xs text-faint transition-colors hover:text-danger"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line px-4 py-4">
        <dl className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="tabular">{formatRupiah(pricing.grossSubtotal)}</dd>
          </div>
          {pricing.itemDiscountTotal > 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-muted">Diskon item</dt>
              <dd className="text-accent-strong tabular">
                −{formatRupiah(pricing.itemDiscountTotal)}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between">
            <dt className="text-muted">Diskon pesanan</dt>
            <dd className="flex items-center gap-2">
              {pricing.orderDiscountTotal > 0 && (
                <span className="text-accent-strong tabular">
                  −{formatRupiah(pricing.orderDiscountTotal)}
                </span>
              )}
              <button
                type="button"
                onClick={onEditOrderDiscount}
                className="text-xs font-medium text-accent-strong hover:underline"
              >
                {pricing.orderDiscountTotal > 0 ? 'Ubah' : 'Tambah'}
              </button>
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-muted">Pajak</dt>
            <dd className="text-muted">0%</dd>
          </div>
          {pricing.rounding !== 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-muted">Pembulatan</dt>
              <dd className="tabular">{formatRupiah(pricing.rounding)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-dashed border-line-strong pt-3">
            <dt className="font-medium">Total</dt>
            <dd className="text-lg font-semibold tabular">{formatRupiah(pricing.total)}</dd>
          </div>
        </dl>

        <button
          type="button"
          disabled={itemCount === 0}
          onClick={() => {
            onAfterPay?.()
            onPay()
          }}
          className={cn(
            'mt-3 flex h-12 w-full items-center justify-center rounded-control text-sm font-semibold transition-colors',
            itemCount === 0
              ? 'cursor-not-allowed bg-surface-muted text-faint'
              : 'bg-accent text-surface hover:bg-accent-strong',
          )}
        >
          {hasShift ? 'Bayar' : 'Buka shift untuk bayar'}
          {itemCount > 0 && hasShift && (
            <span className="ml-2 tabular">{formatRupiah(pricing.total)}</span>
          )}
        </button>

        <p className="mt-2 text-center text-[11px] text-faint">Tunai · QRIS · Kartu</p>
      </div>
    </div>
  )
}
