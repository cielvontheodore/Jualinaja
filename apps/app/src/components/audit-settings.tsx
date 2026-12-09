import { ScrollText } from 'lucide-react'
import { useState } from 'react'
import { formatDateTime } from '../lib/format'
import { useAuditLogs } from '../lib/queries'

const ACTION_LABEL: Record<string, string> = {
  'sale.void': 'Void transaksi',
  'sale.refund': 'Refund',
  'stock.adjustment': 'Penyesuaian stok',
  'stock.opname': 'Opname',
  'product.create': 'Tambah produk',
  'product.update': 'Edit produk',
  'product.archive': 'Nonaktifkan produk',
  'shift.open': 'Buka shift',
  'shift.close': 'Tutup shift',
  'shift.cash_movement': 'Kas masuk/keluar',
  'user.create': 'Tambah pengguna',
  'user.pin': 'Ubah PIN',
  'user.disable': 'Nonaktifkan pengguna',
}

export function AuditSettings() {
  const logs = useAuditLogs(50)
  const [filter, setFilter] = useState('all')
  const rows = (logs.data ?? []).filter((log) => filter === 'all' || log.action === filter)

  return (
    <section className="mt-5 rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
          <ScrollText aria-hidden className="size-4.5" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-sm font-semibold">Audit</h2>
          <p className="text-xs text-muted">Aksi sensitif di perangkat ini.</p>
        </div>
      </header>

      <div className="px-4 pt-3">
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label="Filter audit"
          className="h-9 rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
        >
          <option value="all">Semua aksi</option>
          {Object.entries(ACTION_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {logs.isPending ? (
        <p className="px-4 py-4 text-sm text-muted">Memuat audit…</p>
      ) : logs.isError ? (
        <p className="px-4 py-4 text-sm text-danger">Gagal memuat audit.</p>
      ) : rows.length > 0 ? (
        <ul className="divide-y divide-line">
          {rows.map((log) => (
            <li
              key={log.id}
              className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5"
            >
              <div>
                <p className="text-sm">{ACTION_LABEL[log.action] ?? log.action}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {log.entity}
                  {log.entityId ? ` · ${log.entityId.slice(-6)}` : ''}
                  {log.userId ? ` · user ${log.userId.slice(-6)}` : ''}
                </p>
              </div>
              <span className="text-xs text-muted tabular">{formatDateTime(log.createdAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-muted">Belum ada aktivitas sensitif.</p>
      )}
    </section>
  )
}
