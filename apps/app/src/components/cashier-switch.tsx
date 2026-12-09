import { getLocalUserPin } from '@jualinaja/db'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getDatabase } from '../db'
import { verifyPin } from '../lib/pin'
import { useLocalUsers } from '../lib/queries'
import { SESSION, saveSession } from '../lib/session'
import { Modal } from './modal'

export function CashierSwitchDialog({
  open,
  onClose,
}: {
  readonly open: boolean
  readonly onClose: () => void
}) {
  const users = useLocalUsers()
  const [selected, setSelected] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setSelected(null)
      setPin('')
      setError(null)
    }
  }, [open])

  const user = users.data?.find((item) => item.id === selected) ?? null

  async function handleSubmit() {
    if (!user) return
    setBusy(true)
    setError(null)
    try {
      const database = await getDatabase()
      const stored = await getLocalUserPin(database, user.id)
      if (!stored) throw new Error('PIN pengguna ini belum diatur')
      if (!(await verifyPin(pin, stored))) throw new Error('PIN salah')
      saveSession({
        ...SESSION,
        userId: user.id,
        cashierName: user.name,
        role: user.role ?? 'cashier',
      })
      window.location.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal masuk')
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Ganti kasir" description="Masuk dengan PIN.">
      <div className="space-y-3 px-4 py-4">
        <ul className="divide-y divide-line overflow-hidden rounded-control border border-line">
          {(users.data ?? []).map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  setSelected(item.id)
                  setPin('')
                  setError(null)
                }}
                disabled={!item.hasPin}
                className={
                  selected === item.id
                    ? 'flex w-full items-center justify-between bg-accent-soft px-3 py-2.5 text-left'
                    : 'flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-surface-muted disabled:opacity-50'
                }
              >
                <span>
                  <span className="block text-sm font-medium">{item.name}</span>
                  <span className="block text-xs text-muted">
                    {item.role ?? 'kasir'}
                    {item.hasPin ? '' : ' · PIN belum diatur'}
                  </span>
                </span>
                {item.id === SESSION.userId && (
                  <span className="text-[11px] text-muted">aktif</span>
                )}
              </button>
            </li>
          ))}
        </ul>

        {user && (
          <>
            <label className="block">
              <span className="text-xs font-medium text-muted">PIN {user.name}</span>
              <input
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                aria-label="PIN kasir"
                className="mt-1 h-11 w-full rounded-control border border-line bg-surface px-3 text-lg tracking-[0.3em] tabular focus:border-accent focus:outline-none"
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

            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={busy || pin.length < 4}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {busy && <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />}
              Masuk sebagai {user.name}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
