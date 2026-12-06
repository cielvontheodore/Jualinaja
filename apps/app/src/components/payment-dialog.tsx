import { type CartState, type OrderPricing, uuidv7 } from '@jualinaja/core'
import { createSale, nextOrderNumber, type SalePaymentInput } from '@jualinaja/db'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CreditCard, Minus, QrCode, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { getDatabase } from '../db'
import { cn } from '../lib/cn'
import { formatRupiah } from '../lib/format'
import { queryKeys } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'
import { useShift } from './shift-context'

interface PaymentDialogProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly cart: CartState
  readonly pricing: OrderPricing
  readonly onCompleted: (orderId: string) => void
}

type NonCashMethod = 'qris' | 'card'

interface NonCashPayment {
  readonly id: string
  readonly method: NonCashMethod
  readonly amount: string
}

const METHOD_LABEL: Record<NonCashMethod, string> = {
  qris: 'QRIS',
  card: 'Kartu',
}

function parseAmount(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits.length === 0 ? 0 : Number(digits)
}

function isDuplicateNumber(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed: orders')
}

function quickCashOptions(amount: number): number[] {
  const rounded = Math.ceil(amount / 10_000) * 10_000
  return [...new Set([amount, rounded, 50_000, 100_000])]
    .filter((option) => option >= amount)
    .sort((a, b) => a - b)
    .slice(0, 4)
}

export function PaymentDialog({ open, onClose, cart, pricing, onCompleted }: PaymentDialogProps) {
  const { shift } = useShift()
  const queryClient = useQueryClient()
  const [cash, setCash] = useState('')
  const [nonCash, setNonCash] = useState<NonCashPayment[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setCash('')
      setNonCash([])
      setError(null)
    }
  }, [open])

  const nonCashTotal = useMemo(
    () => nonCash.reduce((sum, payment) => sum + parseAmount(payment.amount), 0),
    [nonCash],
  )
  const due = pricing.total - nonCashTotal
  const cashTendered = parseAmount(cash)
  const change = due > 0 ? cashTendered - due : 0
  const overpaidNonCash = due < 0
  const nonCashValid = nonCash.every((payment) => parseAmount(payment.amount) > 0)
  const cashReady = due === 0 || cashTendered >= due
  const canSubmit = shift !== null && !overpaidNonCash && nonCashValid && cashReady
  const options = useMemo(() => quickCashOptions(Math.max(0, due)), [due])

  function addNonCash(method: NonCashMethod) {
    const remaining = pricing.total - nonCashTotal
    if (remaining <= 0) return
    setNonCash((previous) => [...previous, { id: uuidv7(), method, amount: String(remaining) }])
  }

  function updateNonCash(id: string, amount: string) {
    setNonCash((previous) =>
      previous.map((payment) => (payment.id === id ? { ...payment, amount } : payment)),
    )
  }

  function removeNonCash(id: string) {
    setNonCash((previous) => previous.filter((payment) => payment.id !== id))
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!shift) throw new Error('Shift belum dibuka')
      if (overpaidNonCash) throw new Error('Pembayaran non-tunai melebihi total')
      if (!nonCashValid) throw new Error('Nominal pembayaran non-tunai harus lebih dari nol')
      if (!cashReady) throw new Error('Uang tunai kurang dari sisa tagihan')

      const database = await getDatabase()
      const createdAt = Date.now()

      const paymentInputs: SalePaymentInput[] = nonCash.map((payment) => ({
        method: payment.method,
        amount: parseAmount(payment.amount),
        tendered: parseAmount(payment.amount),
      }))
      if (due > 0) {
        paymentInputs.push({ method: 'cash', amount: due, tendered: cashTendered })
      }

      for (let attempt = 0; attempt < 3; attempt++) {
        const number = await nextOrderNumber(database, {
          businessId: SESSION.businessId,
          outletCode: SESSION.outletCode,
          deviceCode: SESSION.deviceCode,
          date: new Date(createdAt),
          timeZone: SESSION.timeZone,
        })

        try {
          return await createSale(database, {
            id: uuidv7(createdAt),
            businessId: SESSION.businessId,
            outletId: SESSION.outletId,
            deviceId: SESSION.deviceId,
            shiftId: shift.id,
            cashierId: SESSION.userId,
            number,
            clientCreatedAt: createdAt,
            subtotal: pricing.grossSubtotal,
            itemDiscountTotal: pricing.itemDiscountTotal,
            orderDiscountTotal: pricing.orderDiscountTotal,
            taxTotal: pricing.taxTotal,
            serviceCharge: pricing.serviceCharge,
            rounding: pricing.rounding,
            total: pricing.total,
            items: cart.lines.map((line) => {
              const priced = pricing.lines.find((item) => item.id === line.key)
              return {
                productId: line.productId,
                variantId: line.variantId ?? null,
                nameSnapshot: line.name,
                skuSnapshot: line.sku ?? null,
                qty: line.qty,
                unitPrice: line.unitPrice,
                unitCost: line.unitCost ?? 0,
                discountAmount: priced?.lineDiscount ?? 0,
                taxRateBps: line.tax?.bps ?? 0,
                taxAmount: priced?.taxAmount ?? 0,
                taxInclusive: line.tax?.inclusive ?? true,
                lineSubtotal: priced?.lineGross ?? line.unitPrice * line.qty,
                lineTotal: priced?.lineTotal ?? line.unitPrice * line.qty,
                note: line.note ?? null,
              }
            }),
            payments: paymentInputs,
          })
        } catch (cause) {
          if (isDuplicateNumber(cause) && attempt < 2) continue
          throw cause
        }
      }

      throw new Error('Tidak bisa membuat nomor transaksi')
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders })
      void queryClient.invalidateQueries({ queryKey: queryKeys.outbox })
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog })
      void queryClient.invalidateQueries({ queryKey: ['shift-summary'] })
      onCompleted(result.orderId)
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Pembayaran gagal')
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pembayaran"
      description={`${cart.lines.length} baris · total ${formatRupiah(pricing.total)}`}
    >
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          if (!canSubmit) return
          mutation.mutate()
        }}
      >
        <div className="rounded-card bg-accent-soft px-4 py-4 text-center">
          <p className="text-xs font-medium text-accent-strong">Total tagihan</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-accent-strong tabular">
            {formatRupiah(pricing.total)}
          </p>
        </div>

        {!shift && (
          <p className="rounded-control bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
            Shift belum dibuka. Tutup dialog ini lalu buka shift dari header.
          </p>
        )}

        {nonCash.length > 0 && (
          <ul className="space-y-2">
            {nonCash.map((payment) => (
              <li key={payment.id} className="flex items-center gap-2">
                <span className="inline-flex w-14 shrink-0 items-center gap-1.5 text-sm text-muted">
                  {payment.method === 'qris' ? (
                    <QrCode aria-hidden className="size-4" strokeWidth={1.75} />
                  ) : (
                    <CreditCard aria-hidden className="size-4" strokeWidth={1.75} />
                  )}
                  {METHOD_LABEL[payment.method]}
                </span>
                <input
                  value={payment.amount}
                  onChange={(event) => updateNonCash(payment.id, event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`Nominal ${METHOD_LABEL[payment.method]}`}
                  className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-sm font-medium tabular focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeNonCash(payment.id)}
                  aria-label={`Hapus ${METHOD_LABEL[payment.method]}`}
                  className="flex size-10 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={due <= 0}
            onClick={() => addNonCash('qris')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-control border border-line bg-surface text-sm font-medium transition-colors hover:border-line-strong hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <QrCode aria-hidden className="size-4" strokeWidth={1.75} />
            QRIS
          </button>
          <button
            type="button"
            disabled={due <= 0}
            onClick={() => addNonCash('card')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-control border border-line bg-surface text-sm font-medium transition-colors hover:border-line-strong hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CreditCard aria-hidden className="size-4" strokeWidth={1.75} />
            Kartu
          </button>
        </div>

        {due > 0 ? (
          <>
            <label className="block">
              <span className="text-xs font-medium text-muted">
                {nonCash.length > 0 ? 'Sisa dibayar tunai' : 'Uang diterima'}
              </span>
              <input
                value={cash}
                onChange={(event) => setCash(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                className="mt-1 h-14 w-full rounded-control border border-line bg-surface px-3 text-2xl font-semibold tabular focus:border-accent focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              {options.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setCash(String(option))}
                  className={cn(
                    'h-10 rounded-control border text-sm font-medium tabular transition-colors',
                    option === due
                      ? 'border-accent/40 bg-accent-soft text-accent-strong hover:bg-accent-soft/70'
                      : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted',
                  )}
                >
                  {option === due ? 'Uang pas' : formatRupiah(option)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCash('')}
                className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-control text-xs text-muted hover:bg-surface-muted hover:text-ink"
              >
                <Minus aria-hidden className="size-3.5" strokeWidth={1.75} />
                Kosongkan
              </button>
            </div>
          </>
        ) : (
          <p className="rounded-control bg-surface-muted px-3 py-2.5 text-center text-sm text-muted">
            {overpaidNonCash
              ? 'Pembayaran non-tunai melebihi total. Kurangi nominalnya.'
              : 'Lunas dengan pembayaran non-tunai.'}
          </p>
        )}

        <div className="space-y-1.5 border-t border-dashed border-line-strong pt-3">
          {nonCash.length > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Non-tunai</span>
              <span className="tabular">{formatRupiah(nonCashTotal)}</span>
            </div>
          )}
          {nonCash.length > 0 && due > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Sisa tunai</span>
              <span className="tabular">{formatRupiah(due)}</span>
            </div>
          )}
          {due > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted">Kembalian</span>
              <span
                className={cn(
                  'text-xl font-semibold tabular',
                  change < 0 ? 'text-danger' : 'text-ink',
                )}
              >
                {change < 0 ? `Kurang ${formatRupiah(Math.abs(change))}` : formatRupiah(change)}
              </span>
            </div>
          )}
        </div>

        {overpaidNonCash && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            Pembayaran non-tunai melebihi total tagihan.
          </p>
        )}

        {!nonCashValid && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            Nominal pembayaran non-tunai harus lebih dari nol.
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!canSubmit || mutation.isPending}
            className="h-12 flex-[1.4] rounded-control bg-accent text-sm font-semibold text-surface transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-faint"
          >
            {mutation.isPending ? 'Menyimpan…' : 'Konfirmasi bayar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
