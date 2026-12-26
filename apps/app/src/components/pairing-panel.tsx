import { Check, Copy, KeyRound, Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { formatDateTime } from '../lib/format'
import { createPairing, getOwnerMe, loginOwner, type PairingCode } from '../lib/sync/api'
import type { SyncConfig } from '../lib/sync/config'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan'
}

export function PairingPanel({ config }: { readonly config: SyncConfig }) {
  const [ownerToken, setOwnerToken] = useState<string | null>(null)
  const [ownerEmail, setOwnerEmail] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pairing, setPairing] = useState<PairingCode | null>(null)
  const [busy, setBusy] = useState<'login' | 'code' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function requestCode(token: string) {
    const result = await createPairing(config.serverUrl, token, {
      name: 'Perangkat baru',
      platform: 'web',
    })
    setPairing(result)
    setCopied(false)
  }

  async function handleLoginAndGenerate() {
    setBusy('login')
    setError(null)
    try {
      const account = await loginOwner(config.serverUrl, { email: email.trim(), password })
      const me = await getOwnerMe(config.serverUrl, account.token)
      if (!me.onboarding) {
        throw new Error('Akun ini belum menyelesaikan onboarding bisnis')
      }
      if (me.onboarding.businessId !== config.businessId) {
        throw new Error('Akun owner ini bukan pemilik bisnis yang terhubung di perangkat ini')
      }
      if (me.onboarding.role !== 'owner' && me.onboarding.role !== 'admin') {
        throw new Error('Hanya owner atau admin yang bisa membuat kode pairing')
      }
      setOwnerToken(account.token)
      setOwnerEmail(account.user.email)
      setPassword('')
      await requestCode(account.token)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function handleGenerateAgain() {
    if (!ownerToken) return
    setBusy('code')
    setError(null)
    try {
      await requestCode(ownerToken)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function handleCopy() {
    if (!pairing) return
    try {
      await navigator.clipboard.writeText(pairing.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('Gagal menyalin kode. Salin manual dari layar.')
    }
  }

  function handleDone() {
    setOwnerToken(null)
    setPairing(null)
    setError(null)
    setCopied(false)
  }

  return (
    <section className="mt-4 rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
          <KeyRound aria-hidden className="size-4.5" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Hubungkan perangkat lain</h2>
          <p className="text-xs text-muted">
            Buat kode pairing 6 digit untuk HP, desktop, atau tablet lain.
          </p>
        </div>
      </header>

      <div className="px-4 py-4">
        {pairing ? (
          <div>
            <div className="rounded-control border border-line bg-surface-muted px-4 py-4 text-center">
              <p className="text-xs text-muted">Kode pairing</p>
              <p className="mt-1 text-3xl font-semibold tracking-[0.35em] tabular">
                {pairing.code}
              </p>
              <p className="mt-1 text-[11px] text-faint tabular">
                Berlaku sampai {formatDateTime(pairing.expiresAt)}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-muted"
              >
                {copied ? (
                  <Check aria-hidden className="size-4" strokeWidth={1.75} />
                ) : (
                  <Copy aria-hidden className="size-4" strokeWidth={1.75} />
                )}
                {copied ? 'Tersalin' : 'Salin kode'}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateAgain()}
                disabled={busy !== null}
                className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent px-3 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
              >
                {busy === 'code' && (
                  <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                )}
                Buat kode baru
              </button>
              <button
                type="button"
                onClick={handleDone}
                className="inline-flex h-9 items-center rounded-control px-3 text-sm text-muted hover:bg-surface-muted"
              >
                Selesai
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-faint">
              Di perangkat baru: buka Sinkron → Punya kode → isi alamat server dan kode di atas.
              {ownerEmail ? ` Kode dibuat oleh ${ownerEmail}.` : ''}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs leading-5 text-muted">
              Masuk sebagai owner untuk membuat kode. Kode hanya berlaku 10 menit dan sekali pakai.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-medium text-muted">Email owner</span>
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  autoComplete="email"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Password owner</span>
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  autoComplete="current-password"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => void handleLoginAndGenerate()}
              disabled={busy !== null || email.trim().length === 0 || password.length === 0}
              className="mt-3 inline-flex h-10 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {busy === 'login' ? (
                <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <LogIn aria-hidden className="size-4" strokeWidth={1.75} />
              )}
              Buat kode pairing
            </button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
          >
            {error}
          </p>
        )}
      </div>
    </section>
  )
}
