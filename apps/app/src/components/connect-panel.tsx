import { ArrowRight, KeyRound, Link2, Loader2, LogIn, ShieldCheck, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { formatDateTime } from '../lib/format'
import {
  createPairing,
  getOwnerMe,
  loginOwner,
  type OnboardingResult,
  type OwnerAccount,
  onboardOwner,
  registerOwner,
} from '../lib/sync/api'
import { activateDevice } from '../lib/sync/connect'

type Mode = 'pair' | 'owner'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan'
}

export function ConnectPanel() {
  const [mode, setMode] = useState<Mode>('pair')
  const [serverUrl, setServerUrl] = useState('')
  const [deviceName, setDeviceName] = useState('Perangkat kasir')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [registerMode, setRegisterMode] = useState(false)
  const [businessName, setBusinessName] = useState('')
  const [outletCode, setOutletCode] = useState('')
  const [outletName, setOutletName] = useState('')
  const [owner, setOwner] = useState<OwnerAccount | null>(null)
  const [onboarding, setOnboarding] = useState<OnboardingResult | null>(null)
  const [generatedCode, setGeneratedCode] = useState<{ code: string; expiresAt: number } | null>(
    null,
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handlePair() {
    setBusy('pair')
    setError(null)
    try {
      await activateDevice({ serverUrl, code: code.trim(), deviceName })
      window.location.reload()
    } catch (cause) {
      setError(errorText(cause))
      setBusy(null)
    }
  }

  async function handleOwnerAuth() {
    setBusy('auth')
    setError(null)
    try {
      const account = registerMode
        ? await registerOwner(serverUrl, { name: ownerName, email, password })
        : await loginOwner(serverUrl, { email, password })
      setOwner(account)
      const me = await getOwnerMe(serverUrl, account.token)
      if (me.onboarding?.businessId && me.onboarding.outletId) {
        setOnboarding({
          userId: account.user.id,
          businessId: me.onboarding.businessId,
          outletId: me.onboarding.outletId,
          role: me.onboarding.role,
        })
      }
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function handleOnboard() {
    if (!owner) return
    setBusy('onboard')
    setError(null)
    try {
      const result = await onboardOwner(serverUrl, owner.token, {
        businessName,
        outletCode,
        outletName,
      })
      setOnboarding(result)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  async function handleActivateOwnerDevice() {
    if (!owner) return
    setBusy('activate')
    setError(null)
    try {
      const pairing = await createPairing(serverUrl, owner.token, {
        name: deviceName,
        platform: 'web',
      })
      await activateDevice({ serverUrl, code: pairing.code, deviceName })
      window.location.reload()
    } catch (cause) {
      setError(errorText(cause))
      setBusy(null)
    }
  }

  async function handleGenerateCode() {
    if (!owner) return
    setBusy('generate')
    setError(null)
    try {
      const pairing = await createPairing(serverUrl, owner.token, {
        name: 'Perangkat baru',
        platform: 'web',
      })
      setGeneratedCode({ code: pairing.code, expiresAt: pairing.expiresAt })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="mt-4 rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
          <Link2 aria-hidden className="size-4.5" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Hubungkan perangkat</h2>
          <p className="text-xs text-muted">
            Perangkat ini belum terhubung ke server. Data tetap tersimpan lokal.
          </p>
        </div>
      </header>

      <div className="px-4 py-4">
        <div className="grid grid-cols-2 gap-2 rounded-control bg-surface-muted p-1">
          <button
            type="button"
            onClick={() => setMode('pair')}
            className={
              mode === 'pair'
                ? 'h-9 rounded-control bg-surface text-sm font-semibold shadow-soft'
                : 'h-9 rounded-control text-sm text-muted'
            }
          >
            Punya kode
          </button>
          <button
            type="button"
            onClick={() => setMode('owner')}
            className={
              mode === 'owner'
                ? 'h-9 rounded-control bg-surface text-sm font-semibold shadow-soft'
                : 'h-9 rounded-control text-sm text-muted'
            }
          >
            Login owner
          </button>
        </div>

        <label className="mt-3 block">
          <span className="text-xs font-medium text-muted">Alamat server (opsional)</span>
          <input
            value={serverUrl}
            onChange={(event) => setServerUrl(event.target.value)}
            autoComplete="off"
            placeholder="Kosongkan untuk server yang sama"
            className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
          />
        </label>

        <label className="mt-3 block">
          <span className="text-xs font-medium text-muted">Nama perangkat</span>
          <input
            value={deviceName}
            onChange={(event) => setDeviceName(event.target.value)}
            autoComplete="off"
            className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
          />
        </label>

        {mode === 'pair' ? (
          <div className="mt-3">
            <label className="block">
              <span className="text-xs font-medium text-muted">Kode pairing</span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 digit dari owner"
                className="mt-1 h-12 w-full rounded-control border border-line bg-surface px-3 text-center text-xl font-semibold tracking-[0.4em] tabular focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => void handlePair()}
              disabled={busy !== null || code.length !== 6}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {busy === 'pair' ? (
                <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Smartphone aria-hidden className="size-4" strokeWidth={1.75} />
              )}
              Hubungkan perangkat
            </button>
            <p className="mt-2 text-[11px] leading-5 text-faint">
              Minta kode ke owner lewat halaman ini di perangkat utama. Kode berlaku 10 menit.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {!owner ? (
              <>
                {registerMode && (
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Nama owner</span>
                    <input
                      value={ownerName}
                      onChange={(event) => setOwnerName(event.target.value)}
                      autoComplete="name"
                      className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-xs font-medium text-muted">Email</span>
                  <input
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    type="email"
                    autoComplete="email"
                    className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-muted">Password</span>
                  <input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type="password"
                    autoComplete={registerMode ? 'new-password' : 'current-password'}
                    className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleOwnerAuth()}
                  disabled={busy !== null || !email || !password || (registerMode && !ownerName)}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
                >
                  {busy === 'auth' ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <LogIn aria-hidden className="size-4" strokeWidth={1.75} />
                  )}
                  {registerMode ? 'Daftar owner' : 'Masuk'}
                </button>
                <button
                  type="button"
                  onClick={() => setRegisterMode((value) => !value)}
                  className="w-full text-center text-xs text-muted hover:text-ink"
                >
                  {registerMode ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}
                </button>
                <p className="text-[11px] leading-5 text-faint">
                  Verifikasi email dimatikan untuk pilot. Gunakan password minimal 8 karakter.
                </p>
              </>
            ) : onboarding ? (
              <div className="space-y-3">
                <p className="rounded-control bg-accent-soft px-3 py-2 text-xs text-accent-strong">
                  Owner terhubung. Bisnis dan outlet sudah siap.
                </p>
                <button
                  type="button"
                  onClick={() => void handleActivateOwnerDevice()}
                  disabled={busy !== null}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
                >
                  {busy === 'activate' ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <ShieldCheck aria-hidden className="size-4" strokeWidth={1.75} />
                  )}
                  Aktifkan perangkat ini
                </button>
                <button
                  type="button"
                  onClick={() => void handleGenerateCode()}
                  disabled={busy !== null}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted disabled:opacity-60"
                >
                  {busy === 'generate' ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />
                  )}
                  Buat kode untuk perangkat lain
                </button>
                {generatedCode && (
                  <div className="rounded-control border border-line bg-surface-muted px-3 py-3 text-center">
                    <p className="text-xs text-muted">Kode pairing</p>
                    <p className="mt-1 text-3xl font-semibold tracking-[0.35em] tabular">
                      {generatedCode.code}
                    </p>
                    <p className="mt-1 text-[11px] text-faint tabular">
                      Berlaku sampai {formatDateTime(generatedCode.expiresAt)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted">Buat bisnis dan outlet pertama.</p>
                <label className="block">
                  <span className="text-xs font-medium text-muted">Nama bisnis</span>
                  <input
                    value={businessName}
                    onChange={(event) => setBusinessName(event.target.value)}
                    autoComplete="organization"
                    placeholder="Toko Contoh"
                    className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Kode outlet</span>
                    <input
                      value={outletCode}
                      onChange={(event) => setOutletCode(event.target.value.toUpperCase())}
                      autoComplete="off"
                      placeholder="TKO"
                      className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm uppercase focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Nama outlet</span>
                    <input
                      value={outletName}
                      onChange={(event) => setOutletName(event.target.value)}
                      autoComplete="off"
                      placeholder="Toko Contoh"
                      className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleOnboard()}
                  disabled={busy !== null || !businessName || !outletCode || !outletName}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
                >
                  {busy === 'onboard' ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <ArrowRight aria-hidden className="size-4" strokeWidth={1.75} />
                  )}
                  Simpan bisnis
                </button>
              </div>
            )}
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
