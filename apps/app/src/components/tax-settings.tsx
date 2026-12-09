import { Percent } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDefaultTaxRate, useUpdateTaxRate } from '../lib/queries'

export function TaxSettings() {
  const tax = useDefaultTaxRate()
  const update = useUpdateTaxRate()
  const [name, setName] = useState('Pajak')
  const [percent, setPercent] = useState('0')
  const [inclusive, setInclusive] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!tax.data) return
    setName(tax.data.name)
    setPercent(String(tax.data.rateBps / 100))
    setInclusive(tax.data.isInclusive)
  }, [tax.data])

  async function handleSave() {
    if (!tax.data) return
    setError(null)
    setNotice(null)
    const rate = Number.parseFloat(percent.replace(',', '.'))
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setError('Tarif pajak harus antara 0 dan 100 persen')
      return
    }
    try {
      await update.mutateAsync({
        taxRateId: tax.data.id,
        baseVersion: tax.data.version,
        name,
        rateBps: Math.round(rate * 100),
        isInclusive: inclusive,
      })
      setNotice('Tarif pajak disimpan. Produk yang kena pajak memakai tarif ini.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyimpan pajak')
    }
  }

  return (
    <section className="mt-5 rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
          <Percent aria-hidden className="size-4.5" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Pajak default</h2>
          <p className="text-xs text-muted">
            Berlaku untuk produk yang opsi “Kena pajak default” aktif.
          </p>
        </div>
      </header>

      <div className="space-y-4 px-4 py-4">
        {tax.isPending ? (
          <p className="text-sm text-muted">Memuat pajak…</p>
        ) : !tax.data ? (
          <p className="text-sm text-danger">Tarif pajak default belum tersedia.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
              <label className="block">
                <span className="text-xs font-medium text-muted">Nama pajak</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Tarif (%)</span>
                <input
                  value={percent}
                  onChange={(event) => setPercent(event.target.value)}
                  inputMode="decimal"
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="tax-mode"
                  checked={inclusive}
                  onChange={() => setInclusive(true)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Harga sudah termasuk pajak
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="tax-mode"
                  checked={!inclusive}
                  onChange={() => setInclusive(false)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Pajak ditambahkan ke total
              </label>
            </div>

            {notice && (
              <p className="rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong">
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

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={update.isPending || name.trim().length === 0}
              className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              {update.isPending ? 'Menyimpan…' : 'Simpan pajak'}
            </button>
            <p className="text-[11px] leading-5 text-faint">
              Pajak inklusif dihitung dari harga jual; eksklusif ditambahkan setelah diskon.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
