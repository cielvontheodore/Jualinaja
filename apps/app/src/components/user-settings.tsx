import type { LocalRole } from '@jualinaja/db'
import { createLocalUser, getLocalUserPin, updateLocalUserPin } from '@jualinaja/db'
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { getDatabase } from '../db'
import { hashPin, verifyPin } from '../lib/pin'
import { queryKeys, useLocalUsers } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

type Mode = { kind: 'create' } | { kind: 'pin'; userId: string; name: string; hasPin: boolean }

export function UserSettings() {
  const users = useLocalUsers()
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<Mode | null>(null)
  const [name, setName] = useState('')
  const [role, setRole] = useState<LocalRole>('cashier')
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [oldPin, setOldPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function reset() {
    setName('')
    setRole('cashier')
    setPin('')
    setPinConfirm('')
    setOldPin('')
    setError(null)
  }

  async function handleSubmit() {
    setError(null)
    if (pin !== pinConfirm) {
      setError('Konfirmasi PIN tidak sama')
      return
    }
    setBusy(true)
    try {
      const database = await getDatabase()
      if (!mode) return
      const pinHash = await hashPin(pin)
      if (mode.kind === 'create') {
        await createLocalUser(database, {
          businessId: SESSION.businessId,
          name,
          role,
          pinHash,
          actorUserId: SESSION.userId,
        })
        setNotice(`Kasir "${name.trim()}" ditambahkan.`)
      } else {
        if (mode.hasPin && oldPin.length > 0) {
          const stored = await getLocalUserPin(database, mode.userId)
          if (!stored || !(await verifyPin(oldPin, stored))) {
            setError('PIN lama salah')
            setBusy(false)
            return
          }
        }
        await updateLocalUserPin(database, {
          userId: mode.userId,
          pinHash,
          businessId: SESSION.businessId,
          actorUserId: SESSION.userId,
        })
        setNotice(`PIN ${mode.name} diperbarui.`)
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.localUsers }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
      setMode(null)
      reset()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyimpan pengguna')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5 rounded-card border border-line bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
            <KeyRound aria-hidden className="size-4.5" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">Pengguna & PIN</h2>
            <p className="text-xs text-muted">Login kasir diverifikasi lokal, tanpa internet.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            reset()
            setMode({ kind: 'create' })
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent px-3 text-xs font-semibold text-surface hover:bg-accent-strong"
        >
          <UserPlus aria-hidden className="size-4" strokeWidth={1.75} />
          Tambah kasir
        </button>
      </header>

      {notice && (
        <p className="mx-4 mt-3 rounded-control bg-accent-soft px-3 py-2 text-xs text-accent-strong">
          {notice}
        </p>
      )}

      <ul className="divide-y divide-line">
        {(users.data ?? []).map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <p className="text-sm font-medium">
                {user.name}
                {user.id === SESSION.userId && (
                  <span className="ml-2 text-[11px] text-accent-strong">sesi aktif</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {user.role ?? 'tanpa role'} · {user.hasPin ? 'PIN aktif' : 'PIN belum diatur'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                reset()
                setMode({ kind: 'pin', userId: user.id, name: user.name, hasPin: user.hasPin })
              }}
              className="h-8 rounded-control border border-line px-3 text-xs font-medium hover:bg-surface-muted"
            >
              {user.hasPin ? 'Ganti PIN' : 'Atur PIN'}
            </button>
          </li>
        ))}
      </ul>

      <Modal
        open={mode !== null}
        onClose={() => {
          setMode(null)
          reset()
        }}
        title={mode?.kind === 'create' ? 'Tambah kasir' : 'Atur PIN'}
        description={mode?.kind === 'pin' ? mode.name : 'PIN diverifikasi di perangkat ini.'}
      >
        <div className="space-y-3 px-4 py-4">
          {mode?.kind === 'create' && (
            <>
              <label className="block">
                <span className="text-xs font-medium text-muted">Nama</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="off"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Role</span>
                <select
                  value={role}
                  onChange={(event) => setRole(event.target.value as LocalRole)}
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                >
                  <option value="cashier">Kasir</option>
                  <option value="admin">Admin</option>
                  <option value="viewer">Viewer</option>
                </select>
              </label>
            </>
          )}

          {mode?.kind === 'pin' && mode.hasPin && (
            <label className="block">
              <span className="text-xs font-medium text-muted">PIN lama</span>
              <input
                value={oldPin}
                onChange={(event) => setOldPin(event.target.value.replace(/\D/g, ''))}
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tracking-[0.3em] tabular focus:border-accent focus:outline-none"
              />
            </label>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-medium text-muted">PIN baru</span>
              <input
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="new-password"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tracking-[0.3em] tabular focus:border-accent focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">Ulangi PIN</span>
              <input
                value={pinConfirm}
                onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ''))}
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="new-password"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tracking-[0.3em] tabular focus:border-accent focus:outline-none"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setMode(null)
                reset()
              }}
              className="h-10 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={
                busy ||
                pin.length < 4 ||
                pin !== pinConfirm ||
                (mode?.kind === 'create' && name.trim().length === 0)
              }
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {busy && <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />}
              Simpan
            </button>
          </div>
        </div>
      </Modal>
    </section>
  )
}
