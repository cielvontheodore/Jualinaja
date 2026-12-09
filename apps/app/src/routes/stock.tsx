import {
  AlertTriangle,
  ArrowDownToLine,
  Boxes,
  ClipboardList,
  Minus,
  PencilLine,
  Plus,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Modal } from '../components/modal'
import { formatDateTime, formatQty, formatRupiah } from '../lib/format'
import {
  useCatalogData,
  useInventoryValue,
  useRecordStockCounts,
  useStockMovements,
  useStockSheet,
} from '../lib/queries'

type Tab = 'ringkasan' | 'opname' | 'riwayat'

interface AdjustTarget {
  readonly productId: string
  readonly variantId: string | null
  readonly name: string
  readonly unit: string
  readonly current: number
}

const MOVEMENT_LABEL: Record<string, string> = {
  sale: 'Penjualan',
  refund: 'Refund',
  adjustment: 'Penyesuaian',
  opname: 'Opname',
  purchase_receive: 'Penerimaan',
  transfer_in: 'Transfer masuk',
  transfer_out: 'Transfer keluar',
  waste: 'Rusak',
}

function stockStatus(
  stock: number,
  threshold: number,
): {
  label: string
  className: string
} {
  if (stock < 0) return { label: 'Minus', className: 'text-danger' }
  if (threshold > 0 && stock <= threshold) return { label: 'Rendah', className: 'text-warning' }
  return { label: 'Aman', className: 'text-muted' }
}

function downloadCsv(rows: ReadonlyArray<ReadonlyArray<string | number>>, filename: string) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value)
          return text.includes(',') || text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text
        })
        .join(','),
    )
    .join('\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function AdjustDialog({
  target,
  onClose,
  onSaved,
}: {
  readonly target: AdjustTarget | null
  readonly onClose: () => void
  readonly onSaved: (message: string) => void
}) {
  const mutation = useRecordStockCounts()
  const [counted, setCounted] = useState(String(target?.current ?? ''))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const previous = target?.current ?? 0
  const next = Number.parseFloat((counted || String(previous)).replace(',', '.'))
  const delta = Number.isFinite(next) ? next - previous : 0

  function reset() {
    setCounted(String(previous))
    setReason('')
    setError(null)
  }

  async function handleSubmit() {
    if (!target) return
    setError(null)
    if (!Number.isFinite(next) || next < 0) {
      setError('Stok hitung harus angka tidak negatif')
      return
    }
    if (reason.trim().length === 0) {
      setError('Alasan wajib diisi')
      return
    }
    try {
      await mutation.mutateAsync({
        type: 'adjustment',
        reason,
        items: [{ productId: target.productId, variantId: target.variantId, countedQty: next }],
      })
      onSaved(
        delta === 0
          ? 'Stok tidak berubah.'
          : `Stok ${target.name} disesuaikan ${formatQty(delta)}.`,
      )
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyesuaikan stok')
    }
  }

  return (
    <Modal
      open={target !== null}
      onClose={() => {
        reset()
        onClose()
      }}
      title="Sesuaikan stok"
      description={target?.name}
    >
      <div className="space-y-4 px-4 py-4">
        <dl className="grid grid-cols-3 gap-2 rounded-control bg-surface-muted px-3 py-3 text-center text-sm">
          <div>
            <dt className="text-xs text-muted">Sistem</dt>
            <dd className="mt-0.5 font-semibold tabular">{formatQty(previous)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Hitung</dt>
            <dd className="mt-0.5 font-semibold tabular">
              {Number.isFinite(next) ? formatQty(next) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Selisih</dt>
            <dd
              className={
                delta === 0
                  ? 'mt-0.5 font-semibold tabular'
                  : delta > 0
                    ? 'mt-0.5 font-semibold text-accent-strong tabular'
                    : 'mt-0.5 font-semibold text-danger tabular'
              }
            >
              {delta > 0 ? '+' : ''}
              {Number.isFinite(delta) ? formatQty(delta) : '—'}
            </dd>
          </div>
        </dl>

        <label className="block">
          <span className="text-xs font-medium text-muted">Stok hitung</span>
          <input
            value={counted}
            onChange={(event) => setCounted(event.target.value)}
            inputMode="decimal"
            className="mt-1 h-11 w-full rounded-control border border-line bg-surface px-3 text-lg font-semibold tabular focus:border-accent focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-muted">Alasan</span>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            autoComplete="off"
            placeholder="Barang rusak, salah hitung, opname"
            className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
          />
        </label>

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              reset()
              onClose()
            }}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={mutation.isPending}
            className="h-11 flex-[1.3] rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            {mutation.isPending ? 'Menyimpan…' : 'Simpan'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function StockPage() {
  const [tab, setTab] = useState<Tab>('ringkasan')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null)
  const [opnameReason, setOpnameReason] = useState('')
  const [counted, setCounted] = useState<Record<string, string>>({})
  const mutation = useRecordStockCounts()

  const inventory = useInventoryValue()
  const catalog = useCatalogData()
  const sheet = useStockSheet()
  const movements = useStockMovements(200)

  const needle = query.trim().toLowerCase()
  const products = (catalog.data?.products ?? []).filter(
    (product) =>
      needle.length === 0 ||
      product.name.toLowerCase().includes(needle) ||
      product.sku?.toLowerCase().includes(needle),
  )

  const sheetRows = sheet.data?.rows ?? []
  const filteredSheet = sheetRows.filter(
    (row) =>
      needle.length === 0 ||
      row.productName.toLowerCase().includes(needle) ||
      row.sku?.toLowerCase().includes(needle),
  )

  const opnameChanges = useMemo(() => {
    const items: Array<{
      productId: string
      variantId: string | null
      name: string
      previous: number
      counted: number
      delta: number
    }> = []
    for (const row of sheetRows) {
      if (row.variants.length > 0) {
        for (const variant of row.variants) {
          const key = `${row.productId}:${variant.variantId}`
          const raw = counted[key]
          if (raw === undefined || raw.trim() === '') continue
          const value = Number.parseFloat(raw.replace(',', '.'))
          if (!Number.isFinite(value) || value < 0) continue
          if (Math.abs(value - variant.stock) < 1e-6) continue
          items.push({
            productId: row.productId,
            variantId: variant.variantId,
            name: `${row.productName} — ${variant.name}`,
            previous: variant.stock,
            counted: value,
            delta: value - variant.stock,
          })
        }
        continue
      }
      const key = `${row.productId}:`
      const raw = counted[key]
      if (raw === undefined || raw.trim() === '') continue
      const value = Number.parseFloat(raw.replace(',', '.'))
      if (!Number.isFinite(value) || value < 0) continue
      if (Math.abs(value - row.stock) < 1e-6) continue
      items.push({
        productId: row.productId,
        variantId: null,
        name: row.productName,
        previous: row.stock,
        counted: value,
        delta: value - row.stock,
      })
    }
    return items
  }, [counted, sheetRows])

  function setCount(key: string, value: string) {
    setCounted((previous) => ({ ...previous, [key]: value }))
  }

  function openAdjust(row: {
    productId: string
    productName: string
    unit: string
    stock: number
    variants: ReadonlyArray<{ variantId: string; name: string; stock: number }>
  }) {
    if (row.variants.length > 0) {
      setTab('opname')
      setNotice('Produk ini punya varian. Sesuaikan lewat tabel opname.')
      return
    }
    setAdjustTarget({
      productId: row.productId,
      variantId: null,
      name: row.productName,
      unit: row.unit,
      current: row.stock,
    })
  }

  async function handleOpname() {
    setNotice(null)
    if (opnameChanges.length === 0) {
      setNotice('Belum ada selisih untuk disimpan.')
      return
    }
    if (opnameReason.trim().length === 0) {
      setNotice('Alasan opname wajib diisi.')
      return
    }
    try {
      await mutation.mutateAsync({
        type: 'opname',
        reason: opnameReason,
        items: opnameChanges.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          countedQty: item.counted,
        })),
      })
      setCounted({})
      setOpnameReason('')
      setNotice(`${opnameChanges.length} item opname disimpan.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Gagal menyimpan opname')
    }
  }

  function handleExport() {
    downloadCsv(
      [
        ['Produk', 'SKU', 'Stok sistem', 'Stok hitung', 'Selisih'],
        ...opnameChanges.map((item) => [item.name, '', item.previous, item.counted, item.delta]),
      ],
      `opname-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  const summary = inventory.data
  const movementRows = (movements.data ?? []).filter(
    (row) =>
      needle.length === 0 ||
      row.productName.toLowerCase().includes(needle) ||
      row.note?.toLowerCase().includes(needle),
  )

  return (
    <div className="px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Stok</h1>
          <p className="mt-0.5 text-sm text-muted">Persediaan, opname, dan riwayat movement.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('opname')}
            className="inline-flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            <ClipboardList aria-hidden className="size-4" strokeWidth={1.75} />
            Opname
          </button>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="mt-4 rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong"
        >
          {notice}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="grid grid-cols-3 gap-1 rounded-control bg-surface-muted p-1 sm:w-auto">
          {(
            [
              ['ringkasan', 'Ringkasan'],
              ['opname', 'Opname'],
              ['riwayat', 'Riwayat'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={
                tab === value
                  ? 'h-9 rounded-control bg-surface px-3 text-sm font-semibold shadow-soft'
                  : 'h-9 rounded-control px-3 text-sm text-muted'
              }
            >
              {label}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari produk atau SKU"
          className="h-9 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-sm placeholder:text-faint focus:border-accent focus:outline-none sm:max-w-xs"
        />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total stok', value: formatQty(summary?.stock ?? 0), icon: Boxes },
          {
            label: 'Nilai persediaan',
            value: formatRupiah(summary?.value ?? 0),
            icon: ArrowDownToLine,
          },
          { label: 'Stok rendah', value: String(summary?.lowStock ?? 0), icon: AlertTriangle },
          { label: 'Stok minus', value: String(summary?.negativeStock ?? 0), icon: Minus },
        ].map((card) => (
          <div key={card.label} className="rounded-card border border-line bg-surface px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <card.icon aria-hidden className="size-3.5" strokeWidth={1.75} />
              {card.label}
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular">{card.value}</dd>
          </div>
        ))}
      </dl>

      {tab === 'ringkasan' && (
        <div className="mt-5 overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Produk</th>
                <th className="px-4 py-2.5 text-right font-medium">Stok</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Ambang</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {products.map((product) => {
                const status = stockStatus(product.stock, product.lowStockThreshold)
                return (
                  <tr key={product.id}>
                    <td className="px-4 py-3">
                      <span className="font-medium">{product.name}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {product.sku ?? '—'}
                        {product.variants.length > 0 ? ` · ${product.variants.length} varian` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular">
                      {formatQty(product.stock)} {product.unit}
                    </td>
                    <td className="hidden px-4 py-3 text-right text-muted tabular sm:table-cell">
                      {product.lowStockThreshold > 0 ? product.lowStockThreshold : '—'}
                    </td>
                    <td className={`px-4 py-3 text-xs ${status.className}`}>{status.label}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          openAdjust({
                            productId: product.id,
                            productName: product.name,
                            unit: product.unit,
                            stock: product.stock,
                            variants: product.variants.map((variant) => ({
                              variantId: variant.id,
                              name: variant.name,
                              stock: variant.stock,
                            })),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-accent-strong hover:bg-accent-soft"
                      >
                        <PencilLine aria-hidden className="size-3.5" strokeWidth={1.75} />
                        Sesuaikan
                      </button>
                    </td>
                  </tr>
                )
              })}
              {products.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted">
                    Produk tidak ditemukan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'opname' && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              Masukkan stok hasil hitung fisik. Hanya baris yang berubah yang disimpan.
            </p>
            <button
              type="button"
              onClick={handleExport}
              disabled={opnameChanges.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-xs font-medium hover:bg-surface-muted disabled:opacity-50"
            >
              Ekspor CSV
            </button>
          </div>

          <div className="mt-3 overflow-x-auto rounded-card border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-surface-muted text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Produk</th>
                  <th className="px-4 py-2.5 text-right font-medium">Sistem</th>
                  <th className="px-4 py-2.5 text-right font-medium">Hitung</th>
                  <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                    Selisih
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredSheet.map((row) =>
                  row.variants.length > 0 ? (
                    row.variants.map((variant) => {
                      const key = `${row.productId}:${variant.variantId}`
                      const raw = counted[key] ?? ''
                      const next =
                        raw.trim() === '' ? variant.stock : Number.parseFloat(raw.replace(',', '.'))
                      const delta = Number.isFinite(next) ? next - variant.stock : 0
                      return (
                        <tr key={key}>
                          <td className="px-4 py-2.5">
                            <span className="font-medium">{row.productName}</span>
                            <span className="mt-0.5 block text-xs text-muted">
                              Varian {variant.name}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right text-muted tabular">
                            {formatQty(variant.stock)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <input
                              value={raw}
                              onChange={(event) => setCount(key, event.target.value)}
                              inputMode="decimal"
                              placeholder={String(variant.stock)}
                              className="h-9 w-24 rounded-control border border-line bg-surface px-2 text-right text-sm tabular focus:border-accent focus:outline-none"
                            />
                          </td>
                          <td
                            className={
                              delta === 0
                                ? 'hidden px-4 py-2.5 text-right text-muted tabular sm:table-cell'
                                : delta > 0
                                  ? 'hidden px-4 py-2.5 text-right text-accent-strong tabular sm:table-cell'
                                  : 'hidden px-4 py-2.5 text-right text-danger tabular sm:table-cell'
                            }
                          >
                            {delta > 0 ? '+' : ''}
                            {formatQty(delta)}
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr key={`${row.productId}:`}>
                      <td className="px-4 py-2.5">
                        <span className="font-medium">{row.productName}</span>
                        <span className="mt-0.5 block text-xs text-muted">{row.sku ?? '—'}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted tabular">
                        {formatQty(row.stock)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {(() => {
                          const key = `${row.productId}:`
                          const raw = counted[key] ?? ''
                          const next =
                            raw.trim() === '' ? row.stock : Number.parseFloat(raw.replace(',', '.'))
                          const delta = Number.isFinite(next) ? next - row.stock : 0
                          return (
                            <>
                              <input
                                value={raw}
                                onChange={(event) => setCount(key, event.target.value)}
                                inputMode="decimal"
                                placeholder={String(row.stock)}
                                className="h-9 w-24 rounded-control border border-line bg-surface px-2 text-right text-sm tabular focus:border-accent focus:outline-none"
                              />
                              <span
                                className={
                                  delta === 0
                                    ? 'mt-0.5 block text-[11px] text-muted tabular sm:hidden'
                                    : delta > 0
                                      ? 'mt-0.5 block text-[11px] text-accent-strong tabular sm:hidden'
                                      : 'mt-0.5 block text-[11px] text-danger tabular sm:hidden'
                                }
                              >
                                {delta > 0 ? '+' : ''}
                                {formatQty(delta)}
                              </span>
                            </>
                          )
                        })()}
                      </td>
                      <td className="hidden px-4 py-2.5 text-right text-muted tabular sm:table-cell">
                        {(() => {
                          const key = `${row.productId}:`
                          const raw = counted[key] ?? ''
                          const next =
                            raw.trim() === '' ? row.stock : Number.parseFloat(raw.replace(',', '.'))
                          const delta = Number.isFinite(next) ? next - row.stock : 0
                          return `${delta > 0 ? '+' : ''}${formatQty(delta)}`
                        })()}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="text-xs font-medium text-muted">Catatan opname</span>
              <input
                value={opnameReason}
                onChange={(event) => setOpnameReason(event.target.value)}
                autoComplete="off"
                placeholder="Opname akhir bulan"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => void handleOpname()}
              disabled={mutation.isPending || opnameChanges.length === 0}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
            >
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              {mutation.isPending ? 'Menyimpan…' : `Simpan ${opnameChanges.length} selisih`}
            </button>
          </div>
        </div>
      )}

      {tab === 'riwayat' && (
        <div className="mt-5 overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Produk</th>
                <th className="px-4 py-2.5 font-medium">Tipe</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Catatan</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {movementRows.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2.5">
                    <span className="font-medium">{row.productName}</span>
                    <span className="mt-0.5 block text-xs text-muted">{row.sku ?? '—'}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted">
                    {MOVEMENT_LABEL[row.type] ?? row.type}
                  </td>
                  <td
                    className={
                      row.qtyDelta >= 0
                        ? 'px-4 py-2.5 text-right text-accent-strong tabular'
                        : 'px-4 py-2.5 text-right text-danger tabular'
                    }
                  >
                    {row.qtyDelta > 0 ? '+' : ''}
                    {formatQty(row.qtyDelta)}
                  </td>
                  <td className="hidden max-w-56 truncate px-4 py-2.5 text-xs text-muted md:table-cell">
                    {row.note ?? '—'}
                  </td>
                  <td className="hidden px-4 py-2.5 text-xs text-muted tabular sm:table-cell">
                    {formatDateTime(row.createdAt)}
                  </td>
                </tr>
              ))}
              {movementRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted">
                    Belum ada pergerakan stok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <AdjustDialog
        key={adjustTarget ? `${adjustTarget.productId}:${adjustTarget.variantId ?? ''}` : 'none'}
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onSaved={(message) => setNotice(message)}
      />
    </div>
  )
}
