import { uuidv7 } from '@jualinaja/core'
import type { OrderDetail, OrderDetailItem, RefundSaleInput } from '@jualinaja/db'
import { useEffect, useState } from 'react'
import { formatQty, formatRupiah } from '../lib/format'
import { useActiveShift, useOrderDetail, useRefundSale } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

type RefundMethod = RefundSaleInput['method']

export interface RefundTarget {
  readonly id: string
  readonly number: string
}

interface RefundDialogProps {
  readonly order: RefundTarget | null
  readonly onClose: () => void
}

const METHOD_OPTIONS: ReadonlyArray<{ value: RefundMethod; label: string }> = [
  { value: 'cash', label: 'Tunai' },
  { value: 'qris', label: 'QRIS' },
  { value: 'card', label: 'Kartu' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'ewallet', label: 'E-wallet' },
]

const EPSILON = 1e-6

function parseQty(value: string): number {
  return Number.parseFloat(value.replace(',', '.'))
}

function remainingQty(item: OrderDetailItem): number {
  return Math.max(0, item.qty - item.refundedQty)
}

function estimateLine(item: OrderDetailItem, qty: number): number {
  const leftQty = remainingQty(item)
  const leftAmount = Math.max(0, item.lineTotal - item.refundedAmount)
  if (qty >= leftQty - EPSILON) return leftAmount
  return Math.min(leftAmount, Math.round((item.lineTotal * qty) / item.qty))
}

function estimateRefund(detail: OrderDetail, selected: Record<string, string>): number {
  const entries = detail.items
    .filter((item) => selected[item.id] !== undefined)
    .map((item) => ({ item, qty: parseQty(selected[item.id] ?? '') }))
    .filter(({ qty }) => Number.isFinite(qty) && qty > 0)

  const fullyRefunded = detail.items.every((item) => {
    const picked = selected[item.id]
    const qty = picked === undefined ? 0 : parseQty(picked)
    const added = Number.isFinite(qty) && qty > 0 ? qty : 0
    return item.qty - item.refundedQty - added <= EPSILON
  })

  if (fullyRefunded) return Math.max(0, detail.total - detail.refundTotal)

  return entries.reduce((sum, { item, qty }) => sum + estimateLine(item, qty), 0)
}

export function RefundDialog({ order, onClose }: RefundDialogProps) {
  const detail = useOrderDetail(order?.id ?? null)
  const shift = useActiveShift()
  const refund = useRefundSale()
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [method, setMethod] = useState<RefundMethod>('cash')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ amount: number; fullyRefunded: boolean } | null>(null)

  useEffect(() => {
    if (order) {
      setSelected({})
      setMethod('cash')
      setReason('')
      setError(null)
      setDone(null)
    }
  }, [order])

  const data = detail.data
  const activeShift = shift.data
  const estimated = data ? estimateRefund(data, selected) : 0

  function toggleItem(item: OrderDetailItem) {
    setSelected((previous) => {
      if (previous[item.id] !== undefined) {
        const next = { ...previous }
        delete next[item.id]
        return next
      }
      return { ...previous, [item.id]: String(remainingQty(item)) }
    })
  }

  function handleSubmit() {
    if (!order) return
    if (!data) throw new Error('Detail transaksi belum siap')
    if (!activeShift) throw new Error('Buka shift dulu sebelum melakukan refund')
    if (method === 'cash' && activeShift.status !== 'open') {
      throw new Error('Shift sudah ditutup')
    }

    const items = data.items
      .filter((item) => selected[item.id] !== undefined)
      .map((item) => ({ orderItemId: item.id, qty: parseQty(selected[item.id] ?? '') }))

    if (items.length === 0) throw new Error('Pilih minimal satu item untuk direfund')
    for (const item of items) {
      if (!Number.isFinite(item.qty) || item.qty <= 0) {
        throw new Error('Qty refund harus lebih besar dari nol')
      }
    }

    void refund
      .mutateAsync({
        id: uuidv7(),
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
        deviceId: SESSION.deviceId,
        shiftId: activeShift.id,
        userId: SESSION.userId,
        orderId: order.id,
        method,
        reason: reason.trim() || null,
        items,
      })
      .then((result) => {
        setDone({ amount: result.amount, fullyRefunded: result.fullyRefunded })
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Refund gagal diproses')
      })
  }

  return (
    <Modal
      open={order !== null}
      onClose={onClose}
      title={done ? 'Refund tercatat' : 'Refund transaksi'}
      description={order?.number}
      className="sm:max-w-lg"
    >
      {done ? (
        <div className="space-y-3 px-4 py-4">
          <p className="rounded-control bg-accent-soft px-3 py-3 text-sm leading-6 text-accent-strong">
            Refund <strong className="tabular">{formatRupiah(done.amount)}</strong> sudah dicatat.
            Stok sudah dikembalikan. Kembalikan uang ke pembeli sesuai metode yang dipilih.
          </p>
          {done.fullyRefunded && (
            <p className="text-xs text-muted">
              Semua item transaksi ini sudah direfund. Transaksi tidak bisa di-void.
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            Selesai
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            setError(null)
            try {
              handleSubmit()
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : 'Refund gagal diproses')
            }
          }}
        >
          {detail.isPending ? (
            <p className="py-6 text-center text-sm text-muted">Memuat item transaksi…</p>
          ) : detail.isError ? (
            <p className="py-6 text-center text-sm text-danger">
              {detail.error instanceof Error ? detail.error.message : 'Gagal memuat transaksi'}
            </p>
          ) : data ? (
            <>
              {!activeShift && (
                <p className="rounded-control bg-warning-soft px-3 py-2 text-xs text-warning">
                  Tidak ada shift terbuka. Buka shift dulu agar refund tunai masuk ke kas.
                </p>
              )}

              <div className="overflow-x-auto rounded-control border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface-muted text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 text-right font-medium">Sisa</th>
                      <th className="px-3 py-2 text-right font-medium">Qty refund</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.items.map((item) => {
                      const left = remainingQty(item)
                      const checked = selected[item.id] !== undefined
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">
                            <label className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={left <= EPSILON}
                                onChange={() => toggleItem(item)}
                                className="mt-0.5 size-4 accent-[var(--color-accent)]"
                              />
                              <span>
                                <span className="font-medium">{item.name}</span>
                                <span className="mt-0.5 block text-xs text-muted tabular">
                                  {formatRupiah(item.lineTotal)}
                                  {item.refundedQty > 0
                                    ? ` · terrefund ${formatQty(item.refundedQty)}`
                                    : ''}
                                </span>
                              </span>
                            </label>
                          </td>
                          <td className="px-3 py-2.5 text-right text-muted tabular">
                            {left > EPSILON ? formatQty(left) : 'Habis'}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              aria-label={`Qty refund ${item.name}`}
                              value={selected[item.id] ?? ''}
                              onChange={(event) =>
                                setSelected((previous) => ({
                                  ...previous,
                                  [item.id]: event.target.value,
                                }))
                              }
                              disabled={!checked}
                              inputMode="decimal"
                              className="h-8 w-20 rounded-control border border-line bg-surface px-2 text-right text-sm tabular focus:border-accent focus:outline-none disabled:opacity-50"
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <dl className="space-y-1 rounded-control bg-surface-muted px-3 py-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Total transaksi</dt>
                  <dd className="tabular">{formatRupiah(data.total)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Sudah direfund</dt>
                  <dd className="tabular">{formatRupiah(data.refundTotal)}</dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>Perkiraan refund</dt>
                  <dd className="tabular">{formatRupiah(estimated)}</dd>
                </div>
              </dl>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-muted">Metode refund</span>
                  <select
                    aria-label="Metode refund"
                    value={method}
                    onChange={(event) => setMethod(event.target.value as RefundMethod)}
                    className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  >
                    {METHOD_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-muted">Alasan (opsional)</span>
                  <input
                    aria-label="Alasan refund"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Barang rusak, salah beli"
                    className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              <p className="text-xs leading-5 text-muted">
                Stok dikembalikan lewat pergerakan stok. Refund tunai mengurangi kas shift; refund
                non-tunai dicatat tanpa mengubah kas. Transaksi yang sudah direfund tidak bisa
                di-void.
              </p>

              {error && (
                <p
                  role="alert"
                  className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
                >
                  {error}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={refund.isPending || !activeShift || estimated <= 0}
                  className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
                >
                  {refund.isPending ? 'Memproses…' : 'Refund'}
                </button>
              </div>
            </>
          ) : null}
        </form>
      )}
    </Modal>
  )
}
