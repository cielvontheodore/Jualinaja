import { voidSale } from '@jualinaja/db'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { getDatabase } from '../db'
import { formatRupiah } from '../lib/format'
import { queryKeys } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

export interface VoidTarget {
  readonly id: string
  readonly number: string
  readonly total: number
}

interface VoidDialogProps {
  readonly order: VoidTarget | null
  readonly onClose: () => void
}

export function VoidDialog({ order, onClose }: VoidDialogProps) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (order) {
      setReason('')
      setPin('')
      setError(null)
      setDone(false)
    }
  }, [order])

  const mutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Transaksi tidak ditemukan')
      if (pin !== SESSION.demoPin) throw new Error('PIN salah')
      const database = await getDatabase()
      return voidSale(database, {
        orderId: order.id,
        userId: SESSION.userId,
        reason: reason.trim() || undefined,
      })
    },
    onSuccess: () => {
      if (!order) return
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders })
      void queryClient.invalidateQueries({ queryKey: queryKeys.order(order.id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog })
      void queryClient.invalidateQueries({ queryKey: ['shift-summary'] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.outbox })
      setDone(true)
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Gagal membatalkan transaksi')
    },
  })

  return (
    <Modal
      open={order !== null}
      onClose={onClose}
      title={done ? 'Transaksi dibatalkan' : 'Void transaksi'}
      description={order?.number}
    >
      {done ? (
        <div className="space-y-3 px-4 py-4">
          <p className="rounded-control bg-accent-soft px-3 py-3 text-sm leading-6 text-accent-strong">
            Stok sudah dikembalikan dan transaksi ditandai void. Kembalikan uang ke pembeli secara
            manual bila perlu.
          </p>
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
            mutation.mutate()
          }}
        >
          <dl className="space-y-1 rounded-control bg-surface-muted px-3 py-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Nomor</dt>
              <dd className="tabular">{order?.number}</dd>
            </div>
            <div className="flex justify-between font-medium">
              <dt>Total</dt>
              <dd className="tabular">{formatRupiah(order?.total ?? 0)}</dd>
            </div>
          </dl>

          <p className="text-xs leading-5 text-muted">
            Void mengembalikan stok dan mengeluarkan transaksi dari kas shift. Tindakan ini tidak
            bisa dibatalkan.
          </p>

          <label className="block">
            <span className="text-xs font-medium text-muted">Alasan (opsional)</span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              autoComplete="off"
              placeholder="Salah input, pembeli batal"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-muted">PIN kasir</span>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              className="mt-1 h-11 w-full rounded-control border border-line bg-surface px-3 text-lg tracking-[0.3em] tabular focus:border-accent focus:outline-none"
            />
            <span className="mt-1 block text-[11px] text-faint">PIN demo: 1234</span>
          </label>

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
              disabled={mutation.isPending || pin.length === 0}
              className="h-11 flex-1 rounded-control bg-danger text-sm font-semibold text-surface hover:bg-danger/90 disabled:opacity-60"
            >
              {mutation.isPending ? 'Memproses…' : 'Void transaksi'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
