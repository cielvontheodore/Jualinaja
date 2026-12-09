import { Download, Package, ReceiptText, RotateCcw, TrendingUp, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatDateTime, formatQty, formatRupiah } from '../lib/format'
import { useLocalUsers, useReports } from '../lib/queries'

type Preset = 'today' | '7d' | '30d' | 'custom'

const METHOD_LABEL: Record<string, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  card: 'Kartu',
  transfer: 'Transfer',
  ewallet: 'E-wallet',
  other: 'Lainnya',
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function endOfDay(date: Date): number {
  return startOfDay(date) + 24 * 60 * 60 * 1_000 - 1
}

function csvValue(value: string | number): string {
  const text = String(value)
  return text.includes(',') || text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text
}

export function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('today')
  const [cashierId, setCashierId] = useState('')
  const [customFrom, setCustomFrom] = useState(() => {
    const date = new Date()
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })
  const [customTo, setCustomTo] = useState(() => {
    const date = new Date()
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })

  const range = useMemo(() => {
    const now = new Date()
    if (preset === 'today') return { from: startOfDay(now), to: endOfDay(now) }
    if (preset === '7d') {
      const start = new Date(now)
      start.setDate(start.getDate() - 6)
      return { from: startOfDay(start), to: endOfDay(now) }
    }
    if (preset === '30d') {
      const start = new Date(now)
      start.setDate(start.getDate() - 29)
      return { from: startOfDay(start), to: endOfDay(now) }
    }
    return {
      from: startOfDay(new Date(`${customFrom}T00:00:00`)),
      to: endOfDay(new Date(`${customTo}T00:00:00`)),
    }
  }, [preset, customFrom, customTo])

  const users = useLocalUsers()
  const report = useReports(range.from, range.to, cashierId || undefined)
  const todayRange = useMemo(() => {
    const now = new Date()
    return { from: startOfDay(now), to: endOfDay(now) }
  }, [])
  const today = useReports(todayRange.from, todayRange.to, cashierId || undefined)
  const todaySummary = today.data?.summary
  const summary = report.data?.summary
  const payments = report.data?.payments ?? []
  const topProducts = report.data?.topProducts ?? []
  const cashiers = report.data?.cashiers ?? []
  const categoryRows = report.data?.categories ?? []
  const shiftRows = report.data?.shifts ?? []

  function handleExport() {
    if (!summary) return
    const rows: Array<Array<string | number>> = [
      ['Laporan', `${formatDateTime(range.from)} - ${formatDateTime(range.to)}`],
      ['Omzet', summary.netSales],
      ['Transaksi', summary.transactions],
      ['Item terjual', summary.itemsSold],
      ['Laba kotor', summary.grossProfit],
      ['Diskon item', summary.itemDiscount],
      ['Diskon pesanan', summary.orderDiscount],
      ['Pajak', summary.tax],
      ['Service', summary.serviceCharge],
      ['Pembulatan', summary.rounding],
      ['Void', summary.voidedOrders],
      ['Refund', summary.refundAmount],
      [],
      ['Metode', 'Transaksi', 'Nominal'],
      ...payments.map((row) => [METHOD_LABEL[row.method] ?? row.method, row.count, row.amount]),
      [],
      ['Produk', 'Qty', 'Omzet'],
      ...topProducts.map((row) => [row.name, row.qty, row.revenue]),
      [],
      ['Kasir', 'Transaksi', 'Omzet'],
      ...cashiers.map((row) => [row.name, row.transactions, row.netSales]),
      [],
      ['Kategori', 'Qty', 'Omzet'],
      ...categoryRows.map((row) => [row.name, row.qty, row.revenue]),
      [],
      ['Shift', 'Transaksi', 'Omzet'],
      ...shiftRows.map((row) => [row.shiftId ?? 'Tanpa shift', row.transactions, row.netSales]),
    ]
    const csv = rows.map((row) => row.map(csvValue).join(',')).join('\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `laporan-${new Date().toISOString().slice(0, 10)}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Laporan</h1>
          <p className="mt-0.5 text-sm text-muted">
            Ringkasan penjualan, pembayaran, produk, dan kasir.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={!summary}
          className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted disabled:opacity-50"
        >
          <Download aria-hidden className="size-4" strokeWidth={1.75} />
          Ekspor CSV
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-card border border-line bg-surface px-4 py-3 text-sm">
        <span className="text-xs font-semibold text-muted">Hari ini</span>
        <span>
          Omzet{' '}
          <span className="font-semibold tabular">{formatRupiah(todaySummary?.netSales ?? 0)}</span>
        </span>
        <span>
          Transaksi <span className="font-semibold tabular">{todaySummary?.transactions ?? 0}</span>
        </span>
        <span>
          Item{' '}
          <span className="font-semibold tabular">{formatQty(todaySummary?.itemsSold ?? 0)}</span>
        </span>
        <span>
          Laba kotor{' '}
          <span className="font-semibold tabular">
            {formatRupiah(todaySummary?.grossProfit ?? 0)}
          </span>
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="grid grid-cols-4 gap-1 rounded-control bg-surface-muted p-1">
          {(
            [
              ['today', 'Hari ini'],
              ['7d', '7 hari'],
              ['30d', '30 hari'],
              ['custom', 'Custom'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPreset(value)}
              className={
                preset === value
                  ? 'h-9 rounded-control bg-surface px-3 text-xs font-semibold shadow-soft sm:text-sm'
                  : 'h-9 rounded-control px-3 text-xs text-muted sm:text-sm'
              }
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={cashierId}
          onChange={(event) => setCashierId(event.target.value)}
          aria-label="Filter kasir"
          className="h-9 rounded-control border border-line bg-surface px-2 text-sm focus:border-accent focus:outline-none"
        >
          <option value="">Semua kasir</option>
          {(users.data ?? []).map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </select>
        {preset === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              aria-label="Dari tanggal"
              className="h-9 rounded-control border border-line bg-surface px-2 text-sm focus:border-accent focus:outline-none"
            />
            <span className="text-xs text-muted">s/d</span>
            <input
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              aria-label="Sampai tanggal"
              className="h-9 rounded-control border border-line bg-surface px-2 text-sm focus:border-accent focus:outline-none"
            />
          </div>
        )}
        <span className="text-xs text-muted tabular">
          {formatDateTime(range.from)} — {formatDateTime(range.to)}
        </span>
      </div>

      {report.isPending ? (
        <p className="mt-8 text-sm text-muted">Menghitung laporan…</p>
      ) : report.isError ? (
        <p className="mt-8 text-sm text-danger">Gagal memuat laporan.</p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Omzet', value: formatRupiah(summary?.netSales ?? 0), icon: TrendingUp },
              { label: 'Transaksi', value: String(summary?.transactions ?? 0), icon: ReceiptText },
              { label: 'Item terjual', value: formatQty(summary?.itemsSold ?? 0), icon: Package },
              { label: 'Laba kotor', value: formatRupiah(summary?.grossProfit ?? 0), icon: Wallet },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-card border border-line bg-surface px-4 py-3"
              >
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  <card.icon aria-hidden className="size-3.5" strokeWidth={1.75} />
                  {card.label}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular">{card.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Diskon item', value: formatRupiah(summary?.itemDiscount ?? 0) },
              { label: 'Diskon pesanan', value: formatRupiah(summary?.orderDiscount ?? 0) },
              { label: 'Pajak', value: formatRupiah(summary?.tax ?? 0) },
              {
                label: 'Void',
                value: `${summary?.voidedOrders ?? 0} transaksi`,
                danger: (summary?.voidedOrders ?? 0) > 0,
              },
              {
                label: 'Refund',
                value: `${summary?.refundCount ?? 0} · ${formatRupiah(summary?.refundAmount ?? 0)}`,
                danger: (summary?.refundCount ?? 0) > 0,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-card border border-line bg-surface px-3 py-2.5"
              >
                <dt className="text-[11px] text-muted">{item.label}</dt>
                <dd
                  className={
                    item.danger
                      ? 'mt-0.5 text-sm font-semibold text-danger tabular'
                      : 'mt-0.5 text-sm font-semibold tabular'
                  }
                >
                  {item.value}
                </dd>
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="rounded-card border border-line bg-surface">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">
                Metode pembayaran
              </h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Metode</th>
                    <th className="px-4 py-2 text-right font-medium">Transaksi</th>
                    <th className="px-4 py-2 text-right font-medium">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {payments.map((row) => (
                    <tr key={row.method}>
                      <td className="px-4 py-2.5">{METHOD_LABEL[row.method] ?? row.method}</td>
                      <td className="px-4 py-2.5 text-right text-muted tabular">{row.count}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular">
                        {formatRupiah(row.amount)}
                      </td>
                    </tr>
                  ))}
                  {payments.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                        Belum ada pembayaran.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>

            <section className="rounded-card border border-line bg-surface">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Kasir</h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Nama</th>
                    <th className="px-4 py-2 text-right font-medium">Transaksi</th>
                    <th className="px-4 py-2 text-right font-medium">Omzet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cashiers.map((row) => (
                    <tr key={row.cashierId}>
                      <td className="px-4 py-2.5">{row.name}</td>
                      <td className="px-4 py-2.5 text-right text-muted tabular">
                        {row.transactions}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular">
                        {formatRupiah(row.netSales)}
                      </td>
                    </tr>
                  ))}
                  {cashiers.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                        Belum ada transaksi.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="rounded-card border border-line bg-surface">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Kategori</h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Kategori</th>
                    <th className="px-4 py-2 text-right font-medium">Qty</th>
                    <th className="px-4 py-2 text-right font-medium">Omzet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {categoryRows.map((row) => (
                    <tr key={row.categoryId ?? 'none'}>
                      <td className="px-4 py-2.5">{row.name}</td>
                      <td className="px-4 py-2.5 text-right text-muted tabular">
                        {formatQty(row.qty)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular">
                        {formatRupiah(row.revenue)}
                      </td>
                    </tr>
                  ))}
                  {categoryRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                        Belum ada penjualan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>

            <section className="rounded-card border border-line bg-surface">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Shift</h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Shift</th>
                    <th className="px-4 py-2 text-right font-medium">Transaksi</th>
                    <th className="px-4 py-2 text-right font-medium">Omzet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shiftRows.map((row) => (
                    <tr key={row.shiftId ?? 'none'}>
                      <td className="px-4 py-2.5 text-xs text-muted tabular">
                        {row.shiftId ? row.shiftId.slice(-6) : 'Tanpa shift'}
                        {row.openedAt ? ` · ${formatDateTime(row.openedAt)}` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted tabular">
                        {row.transactions}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular">
                        {formatRupiah(row.netSales)}
                      </td>
                    </tr>
                  ))}
                  {shiftRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                        Belum ada shift.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>

          <section className="mt-4 rounded-card border border-line bg-surface">
            <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">
              Produk terlaris
            </h2>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Produk</th>
                  <th className="px-4 py-2 text-right font-medium">Qty</th>
                  <th className="px-4 py-2 text-right font-medium">Omzet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {topProducts.map((row) => (
                  <tr key={`${row.productId ?? row.name}-${row.name}`}>
                    <td className="px-4 py-2.5">
                      <span className="mr-2 text-xs text-faint tabular">
                        {topProducts.indexOf(row) + 1}.
                      </span>
                      {row.name}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted tabular">
                      {formatQty(row.qty)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular">
                      {formatRupiah(row.revenue)}
                    </td>
                  </tr>
                ))}
                {topProducts.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                      Belum ada produk terjual.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {(summary?.refundCount ?? 0) > 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <RotateCcw aria-hidden className="size-3.5" strokeWidth={1.75} />
              Refund dihitung dari tanggal refund, bukan tanggal transaksi asal.
            </p>
          )}
        </>
      )}
    </div>
  )
}
