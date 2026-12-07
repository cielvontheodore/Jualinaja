import type { Discount } from '@jualinaja/core'
import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'
import { formatRupiah } from '../lib/format'
import { Modal } from './modal'

interface DiscountDialogProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly title: string
  readonly description?: string
  readonly base: number
  readonly current?: Discount
  readonly onApply: (discount: Discount | undefined) => void
}

type Mode = 'percent' | 'amount'

const QUICK_PERCENTS = [5, 10, 15, 20] as const

function parseDigits(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits.length === 0 ? 0 : Number(digits)
}

function parsePercent(value: string): number {
  const normalized = value.replace(',', '.').replace(/[^\d.]/g, '')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

export function DiscountDialog({
  open,
  onClose,
  title,
  description,
  base,
  current,
  onApply,
}: DiscountDialogProps) {
  const [mode, setMode] = useState<Mode>('percent')
  const [value, setValue] = useState('')

  useEffect(() => {
    if (!open) return
    if (current?.kind === 'percent') {
      setMode('percent')
      setValue(String(current.bps / 100))
    } else if (current?.kind === 'amount') {
      setMode('amount')
      setValue(String(current.amount))
    } else {
      setMode('percent')
      setValue('')
    }
  }, [open, current])

  const percent = parsePercent(value)
  const amount = mode === 'percent' ? Math.round((base * percent) / 100) : parseDigits(value)
  const invalidPercent = mode === 'percent' && (percent < 0 || percent > 100)
  const invalidAmount = mode === 'amount' && amount > base
  const canApply = !invalidPercent && !invalidAmount && amount > 0

  function apply() {
    if (!canApply) return
    if (mode === 'percent') {
      onApply({ kind: 'percent', bps: Math.round(percent * 100) })
    } else {
      onApply({ kind: 'amount', amount })
    }
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          apply()
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('percent')
              setValue('')
            }}
            aria-pressed={mode === 'percent'}
            className={cn(
              'h-10 rounded-control border text-sm font-medium transition-colors',
              mode === 'percent'
                ? 'border-accent bg-accent-soft text-accent-strong'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
            )}
          >
            Persen
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('amount')
              setValue('')
            }}
            aria-pressed={mode === 'amount'}
            className={cn(
              'h-10 rounded-control border text-sm font-medium transition-colors',
              mode === 'amount'
                ? 'border-accent bg-accent-soft text-accent-strong'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
            )}
          >
            Nominal
          </button>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-muted">
            {mode === 'percent' ? 'Diskon (%)' : 'Diskon (Rp)'}
          </span>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            inputMode={mode === 'percent' ? 'decimal' : 'numeric'}
            autoComplete="off"
            placeholder={mode === 'percent' ? '0' : '0'}
            className="mt-1 h-12 w-full rounded-control border border-line bg-surface px-3 text-lg font-semibold tabular focus:border-accent focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-4 gap-2">
          {QUICK_PERCENTS.map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => {
                setMode('percent')
                setValue(String(quick))
              }}
              className="h-9 rounded-control border border-line bg-surface text-sm font-medium hover:border-line-strong hover:bg-surface-muted"
            >
              {quick}%
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-control bg-surface-muted px-3 py-2.5 text-sm">
          <span className="text-muted">Potongan</span>
          <span
            className={cn(
              'font-semibold tabular',
              invalidPercent || invalidAmount ? 'text-danger' : 'text-accent-strong',
            )}
          >
            −{formatRupiah(Math.max(0, Math.min(amount, base)))}
          </span>
        </div>

        {(invalidPercent || invalidAmount) && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {invalidPercent
              ? 'Persen harus antara 0 dan 100.'
              : 'Nominal diskon melebihi dasar perhitungan.'}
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
            disabled={!canApply}
            className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            Simpan
          </button>
        </div>

        {current && (
          <button
            type="button"
            onClick={() => {
              onApply(undefined)
              onClose()
            }}
            className="text-xs font-medium text-danger hover:underline"
          >
            Hapus diskon
          </button>
        )}
      </form>
    </Modal>
  )
}
