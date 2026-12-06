import { uuidv7 } from '@jualinaja/core'
import {
  type ActiveShift,
  addCashMovement,
  closeShift,
  getShiftSummary,
  openShift,
  type ShiftCloseSummary,
} from '@jualinaja/db'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft } from 'lucide-react'
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react'
import { getDatabase } from '../db'
import { formatRupiah, formatTime } from '../lib/format'
import { queryKeys, useActiveShift } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

type ShiftDialog = 'open' | 'close' | 'menu' | null

interface ShiftContextValue {
  readonly shift: ActiveShift | null
  readonly isPending: boolean
  readonly openShiftDialog: () => void
  readonly shiftMenuDialog: () => void
}

const ShiftContext = createContext<ShiftContextValue | null>(null)

export function ShiftProvider({ children }: { readonly children: ReactNode }) {
  const active = useActiveShift()
  const [dialog, setDialog] = useState<ShiftDialog>(null)

  const value = useMemo<ShiftContextValue>(
    () => ({
      shift: active.data ?? null,
      isPending: active.isPending,
      openShiftDialog: () => setDialog('open'),
      shiftMenuDialog: () => setDialog('menu'),
    }),
    [active.data, active.isPending],
  )

  return (
    <ShiftContext.Provider value={value}>
      {children}
      <OpenShiftDialog open={dialog === 'open'} onClose={() => setDialog(null)} />
      <ShiftMenuDialog
        open={dialog === 'menu'}
        shift={value.shift}
        onClose={() => setDialog(null)}
        onCloseShift={() => setDialog('close')}
      />
      <CloseShiftDialog
        open={dialog === 'close'}
        shift={value.shift}
        onClose={() => setDialog(null)}
      />
    </ShiftContext.Provider>
  )
}

export function useShift(): ShiftContextValue {
  const context = useContext(ShiftContext)
  if (!context) throw new Error('useShift must be used inside ShiftProvider')
  return context
}

const QUICK_FLOATS = [0, 100_000, 200_000, 500_000] as const

function parseAmount(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits.length === 0 ? 0 : Number(digits)
}

function OpenShiftDialog({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('0')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: async (openingFloat: number) => {
      const database = await getDatabase()
      return openShift(database, {
        id: uuidv7(),
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
        deviceId: SESSION.deviceId,
        userId: SESSION.userId,
        openingFloat,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.shift })
      void queryClient.invalidateQueries({ queryKey: queryKeys.outbox })
      setAmount('0')
      setError(null)
      onClose()
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Gagal membuka shift')
    },
  })

  const value = parseAmount(amount)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Buka shift"
      description="Catat kas awal yang ada di laci sebelum transaksi pertama."
    >
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          mutation.mutate(value)
        }}
      >
        <label className="block">
          <span className="text-xs font-medium text-muted">Kas awal</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            className="mt-1 h-12 w-full rounded-control border border-line bg-surface px-3 text-lg font-semibold tabular focus:border-accent focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          {QUICK_FLOATS.map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => setAmount(String(quick))}
              className="h-10 rounded-control border border-line bg-surface text-sm font-medium tabular transition-colors hover:border-line-strong hover:bg-surface-muted"
            >
              {quick === 0 ? 'Tanpa kas awal' : formatRupiah(quick)}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface transition-colors hover:bg-accent-strong disabled:opacity-60"
          >
            {mutation.isPending ? 'Membuka…' : 'Buka shift'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ShiftMenuDialog({
  open,
  shift,
  onClose,
  onCloseShift,
}: {
  readonly open: boolean
  readonly shift: ActiveShift | null
  readonly onClose: () => void
  readonly onCloseShift: () => void
}) {
  const queryClient = useQueryClient()
  const [view, setView] = useState<'summary' | 'in' | 'out'>('summary')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setView('summary')
      setAmount('')
      setReason('')
      setError(null)
    }
  }, [open])

  const summary = useQuery({
    queryKey: ['shift-summary', shift?.id],
    enabled: open && shift !== null,
    queryFn: async () => {
      if (!shift) return null
      const database = await getDatabase()
      return getShiftSummary(database, shift.id)
    },
  })

  const mutation = useMutation({
    mutationFn: async (type: 'in' | 'out') => {
      if (!shift) throw new Error('Tidak ada shift aktif')
      const value = parseAmount(amount)
      if (value <= 0) throw new Error('Nominal harus lebih dari nol')
      const database = await getDatabase()
      await addCashMovement(database, {
        id: uuidv7(),
        shiftId: shift.id,
        type,
        amount: value,
        reason: reason.trim() || (type === 'in' ? 'Kas masuk' : 'Kas keluar'),
        userId: SESSION.userId,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shift-summary', shift?.id] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.outbox })
      setView('summary')
      setAmount('')
      setReason('')
      setError(null)
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Gagal mencatat kas')
    },
  })

  if (view !== 'summary') {
    const isIn = view === 'in'
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={isIn ? 'Kas masuk' : 'Kas keluar'}
        description={
          isIn ? 'Uang tambahan yang dimasukkan ke laci.' : 'Uang yang diambil dari laci.'
        }
      >
        <form
          className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            setError(null)
            mutation.mutate(view)
          }}
        >
          <label className="block">
            <span className="text-xs font-medium text-muted">Nominal</span>
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              className="mt-1 h-12 w-full rounded-control border border-line bg-surface px-3 text-lg font-semibold tabular focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-muted">Keterangan (opsional)</span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              autoComplete="off"
              placeholder={isIn ? 'Tambah modal' : 'Setor ke bank'}
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
            />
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
              onClick={() => {
                setView('summary')
                setError(null)
              }}
              className="inline-flex h-11 flex-1 items-center justify-center gap-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              <ChevronLeft aria-hidden className="size-4" strokeWidth={1.75} />
              Kembali
            </button>
            <button
              type="submit"
              disabled={mutation.isPending || parseAmount(amount) <= 0}
              className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {mutation.isPending ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Shift aktif"
      description={shift ? `Dibuka ${formatTime(shift.openedAt)}` : undefined}
    >
      <div className="space-y-4 px-4 py-4">
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Kas awal</dt>
            <dd className="tabular">{formatRupiah(summary.data?.openingFloat ?? 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Penjualan tunai</dt>
            <dd className="tabular">{formatRupiah(summary.data?.cashSales ?? 0)}</dd>
          </div>
          {(summary.data?.cashIn ?? 0) > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Kas masuk</dt>
              <dd className="tabular">+{formatRupiah(summary.data?.cashIn ?? 0)}</dd>
            </div>
          )}
          {(summary.data?.cashOut ?? 0) > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Kas keluar</dt>
              <dd className="tabular">−{formatRupiah(summary.data?.cashOut ?? 0)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-dashed border-line-strong pt-2 font-medium">
            <dt>Kas seharusnya</dt>
            <dd className="tabular">{formatRupiah(summary.data?.expectedCash ?? 0)}</dd>
          </div>
        </dl>

        {summary.isError && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {summary.error instanceof Error ? summary.error.message : 'Gagal memuat ringkasan'}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setView('in')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-control border border-line bg-surface text-sm font-medium hover:border-line-strong hover:bg-surface-muted"
          >
            <ArrowDownLeft aria-hidden className="size-4" strokeWidth={1.75} />
            Kas masuk
          </button>
          <button
            type="button"
            onClick={() => setView('out')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-control border border-line bg-surface text-sm font-medium hover:border-line-strong hover:bg-surface-muted"
          >
            <ArrowUpRight aria-hidden className="size-4" strokeWidth={1.75} />
            Kas keluar
          </button>
        </div>

        <button
          type="button"
          onClick={onCloseShift}
          className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong"
        >
          Tutup shift
        </button>
      </div>
    </Modal>
  )
}

function CloseShiftDialog({
  open,
  shift,
  onClose,
}: {
  readonly open: boolean
  readonly shift: ActiveShift | null
  readonly onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ShiftCloseSummary | null>(null)

  const summary = useQuery({
    queryKey: ['shift-summary', shift?.id],
    enabled: open && shift !== null,
    queryFn: async () => {
      if (!shift) return null
      const database = await getDatabase()
      return getShiftSummary(database, shift.id)
    },
  })

  const mutation = useMutation({
    mutationFn: async (countedCash: number) => {
      if (!shift) throw new Error('Tidak ada shift aktif')
      const database = await getDatabase()
      return closeShift(database, {
        shiftId: shift.id,
        userId: SESSION.userId,
        countedCash,
      })
    },
    onSuccess: (summaryResult) => {
      setResult(summaryResult)
      void queryClient.invalidateQueries({ queryKey: queryKeys.shift })
      void queryClient.invalidateQueries({ queryKey: queryKeys.outbox })
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Gagal menutup shift')
    },
  })

  const counted = parseAmount(amount)
  const expected = summary.data?.expectedCash ?? 0
  const difference = counted - expected

  function handleClose() {
    setAmount('0')
    setError(null)
    setResult(null)
    onClose()
  }

  if (result) {
    return (
      <Modal open={open} onClose={handleClose} title="Shift ditutup">
        <div className="space-y-3 px-4 py-4 text-sm">
          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt className="text-muted">Kas seharusnya</dt>
              <dd className="tabular">{formatRupiah(result.expectedCash)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Kas dihitung</dt>
              <dd className="tabular">{formatRupiah(result.countedCash)}</dd>
            </div>
            <div className="flex justify-between border-t border-dashed border-line-strong pt-2 font-medium">
              <dt>Selisih</dt>
              <dd
                className={
                  result.difference === 0
                    ? 'tabular'
                    : result.difference > 0
                      ? 'tabular text-warning'
                      : 'tabular text-danger'
                }
              >
                {result.difference > 0 ? '+' : ''}
                {formatRupiah(result.difference)}
              </dd>
            </div>
          </dl>
          <p className="rounded-control bg-surface-muted px-3 py-2 text-xs leading-5 text-muted">
            {result.status === 'balanced'
              ? 'Kas cocok.'
              : result.status === 'over'
                ? 'Kas lebih. Periksa kembalian atau catatan kas masuk.'
                : 'Kas kurang. Periksa kembalian atau catatan kas keluar.'}
          </p>
          <button
            type="button"
            onClick={handleClose}
            className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            Selesai
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Tutup shift"
      description="Hitung uang fisik di laci, lalu masukkan jumlahnya."
    >
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          mutation.mutate(counted)
        }}
      >
        <dl className="space-y-1.5 rounded-control bg-surface-muted px-3 py-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Kas awal</dt>
            <dd className="tabular">{formatRupiah(summary.data?.openingFloat ?? 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Penjualan tunai</dt>
            <dd className="tabular">{formatRupiah(summary.data?.cashSales ?? 0)}</dd>
          </div>
          <div className="flex justify-between font-medium">
            <dt>Kas seharusnya</dt>
            <dd className="tabular">{formatRupiah(expected)}</dd>
          </div>
        </dl>

        <label className="block">
          <span className="text-xs font-medium text-muted">Kas dihitung</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            className="mt-1 h-12 w-full rounded-control border border-line bg-surface px-3 text-lg font-semibold tabular focus:border-accent focus:outline-none"
          />
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setAmount(String(expected))}
            disabled={summary.isPending}
            className="h-10 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted disabled:opacity-50"
          >
            Uang pas
          </button>
          <button
            type="button"
            onClick={() => setAmount(String(expected + 5_000))}
            disabled={summary.isPending}
            className="h-10 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted disabled:opacity-50"
          >
            +Rp5.000
          </button>
        </div>

        <p
          className={
            difference === 0
              ? 'text-xs text-muted'
              : difference > 0
                ? 'text-xs font-medium text-warning'
                : 'text-xs font-medium text-danger'
          }
        >
          Selisih: {difference > 0 ? '+' : ''}
          {formatRupiah(difference)}
        </p>

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={mutation.isPending || !shift}
            className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            {mutation.isPending ? 'Menutup…' : 'Tutup shift'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ShiftStatus() {
  const { shift, isPending, openShiftDialog, shiftMenuDialog } = useShift()

  if (isPending) {
    return <span className="text-xs text-muted">Memuat shift…</span>
  }

  if (!shift) {
    return (
      <button
        type="button"
        onClick={openShiftDialog}
        className="inline-flex h-7 items-center rounded-full border border-accent/30 bg-accent-soft px-2.5 text-[11px] font-medium text-accent-strong hover:bg-accent-soft/70"
      >
        Buka shift
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={shiftMenuDialog}
      className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[11px] text-muted hover:border-line-strong hover:text-ink"
    >
      <span className="size-1.5 rounded-full bg-accent" aria-hidden />
      Shift {formatTime(shift.openedAt)}
    </button>
  )
}
