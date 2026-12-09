import { exportBackup, importBackup } from '@jualinaja/db'
import { Download, Store, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getDatabase } from '../db'
import { useOutletSettings, useUpdateOutlet } from '../lib/queries'
import { SESSION, saveSession } from '../lib/session'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan'
}

export function StoreSettings() {
  const outlet = useOutletSettings()
  const update = useUpdateOutlet()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [rounding, setRounding] = useState(100)
  const [qris, setQris] = useState(true)
  const [card, setCard] = useState(false)
  const [transfer, setTransfer] = useState(false)
  const [ewallet, setEwallet] = useState(false)
  const [footerNote, setFooterNote] = useState('')
  const [showReturnPolicy, setShowReturnPolicy] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!outlet.data) return
    setName(outlet.data.name)
    setAddress(outlet.data.address ?? '')
    setPhone(outlet.data.phone ?? '')
    setRounding(outlet.data.roundingTo)
    const settings = outlet.data.receiptSettings ?? {}
    const methods =
      (settings.paymentMethods as
        | { qris?: boolean; card?: boolean; transfer?: boolean; ewallet?: boolean }
        | undefined) ?? {}
    setQris(methods.qris ?? true)
    setCard(methods.card ?? false)
    setTransfer(methods.transfer ?? false)
    setEwallet(methods.ewallet ?? false)
    setFooterNote(typeof settings.footerNote === 'string' ? settings.footerNote : '')
    setShowReturnPolicy(settings.showReturnPolicy !== false)
  }, [outlet.data])

  async function handleSave() {
    if (!outlet.data) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await update.mutateAsync({
        baseVersion: outlet.data.version,
        name,
        address: address.trim() || null,
        phone: phone.trim() || null,
        taxMode: outlet.data.taxMode,
        serviceChargeBps: outlet.data.serviceChargeBps,
        roundingTo: rounding,
        receiptSettings: {
          ...(outlet.data.receiptSettings ?? {}),
          paymentMethods: { qris, card, transfer, ewallet },
          footerNote: footerNote.trim(),
          showReturnPolicy,
        },
      })
      saveSession({
        ...SESSION,
        outletName: name.trim(),
        outletAddress: address.trim(),
        roundingTo: rounding,
      })
      setNotice('Profil toko disimpan. Memuat ulang…')
      window.setTimeout(() => window.location.reload(), 700)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  async function handleExport() {
    setError(null)
    try {
      const database = await getDatabase()
      const backup = await exportBackup(database)
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `jualinaja-backup-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      setNotice('Backup diunduh.')
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function handleImport(file: File | undefined) {
    if (!file) return
    const confirmed = window.confirm(
      'Restore akan MENGGANTI seluruh data lokal dengan isi backup. Lanjutkan?',
    )
    if (!confirmed) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as unknown
      const database = await getDatabase()
      await importBackup(database, parsed)
      setNotice('Backup dipulihkan. Memuat ulang…')
      window.setTimeout(() => window.location.reload(), 700)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5 rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
          <Store aria-hidden className="size-4.5" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Profil toko & backup</h2>
          <p className="text-xs text-muted">Nama, alamat, pembulatan, dan cadangan data lokal.</p>
        </div>
      </header>

      <div className="space-y-4 px-4 py-4">
        {outlet.isPending ? (
          <p className="text-sm text-muted">Memuat profil…</p>
        ) : outlet.isError ? (
          <p className="text-sm text-danger">Gagal memuat profil toko.</p>
        ) : outlet.data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-medium text-muted">Nama outlet</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Telepon</span>
                <input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  autoComplete="tel"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-muted">Alamat</span>
              <input
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                autoComplete="street-address"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
              />
            </label>
            <label className="block sm:max-w-48">
              <span className="text-xs font-medium text-muted">Pembulatan total</span>
              <select
                value={rounding}
                onChange={(event) => setRounding(Number(event.target.value))}
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
              >
                <option value={0}>Tanpa pembulatan</option>
                <option value={100}>Ke 100</option>
                <option value={500}>Ke 500</option>
              </select>
            </label>

            <div>
              <p className="text-xs font-medium text-muted">Metode pembayaran aktif</p>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2 text-muted">
                  <input type="checkbox" checked disabled className="size-4" />
                  Tunai
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={qris}
                    onChange={(event) => setQris(event.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  QRIS
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={card}
                    onChange={(event) => setCard(event.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  Kartu
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={transfer}
                    onChange={(event) => setTransfer(event.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  Transfer
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={ewallet}
                    onChange={(event) => setEwallet(event.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  E-wallet
                </label>
              </div>
              <p className="mt-1 text-[11px] text-faint">
                Tunai selalu aktif. Metode lain muncul di dialog bayar bila dicentang.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block">
                <span className="text-xs font-medium text-muted">
                  Catatan footer struk (opsional)
                </span>
                <input
                  value={footerNote}
                  onChange={(event) => setFooterNote(event.target.value)}
                  maxLength={40}
                  placeholder="IG @tokokami"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 pb-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={showReturnPolicy}
                  onChange={(event) => setShowReturnPolicy(event.target.checked)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Tampilkan kebijakan tukar
              </label>
            </div>

            {notice && (
              <p
                role="status"
                className="rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong"
              >
                {notice}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={busy || name.trim().length === 0}
                className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
              >
                Simpan profil
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted"
              >
                <Download aria-hidden className="size-4" strokeWidth={1.75} />
                Unduh backup
              </button>
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted">
                <Upload aria-hidden className="size-4" strokeWidth={1.75} />
                Restore backup
                <input
                  type="file"
                  accept="application/json,.json"
                  aria-label="File backup"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    void handleImport(file)
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            <p className="text-[11px] leading-5 text-faint">
              Backup berisi seluruh database lokal (katalog, transaksi, stok, pengguna, outbox).
              Restore mengganti data di perangkat ini.
            </p>
          </>
        ) : null}
      </div>
    </section>
  )
}
