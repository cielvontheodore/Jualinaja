import { CloudOff, RefreshCw } from 'lucide-react'
import { formatDateTime } from '../lib/format'
import { type OutboxRow, useOutboxEntries, useOutboxSummary } from '../lib/queries'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu',
  retry: 'Coba lagi',
  in_flight: 'Dikirim',
  acked: 'Terkirim',
  failed: 'Gagal',
}

const STATUS_STYLE: Record<string, string> = {
  pending: 'text-muted',
  retry: 'text-warning',
  in_flight: 'text-accent-strong',
  acked: 'text-accent-strong',
  failed: 'text-danger',
}

function summaryCount(summary: Record<string, number> | undefined, status: string): number {
  return summary?.[status] ?? 0
}

function OutboxTable({ rows }: { readonly rows: readonly OutboxRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-line-strong px-4 py-10 text-center text-sm text-muted">
        Outbox kosong. Belum ada perubahan yang menunggu dikirim.
      </p>
    )
  }

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-surface-muted text-xs text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">Perubahan</th>
            <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Waktu</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Percobaan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="px-4 py-3">
                <span className="font-medium tabular">{row.type}</span>
                <span className="mt-0.5 block text-xs text-muted tabular sm:hidden">
                  {formatDateTime(row.createdAt)}
                </span>
                {row.lastError && (
                  <span className="mt-0.5 block max-w-64 truncate text-xs text-danger">
                    {row.lastError}
                  </span>
                )}
              </td>
              <td className="hidden px-4 py-3 text-muted tabular sm:table-cell">
                {formatDateTime(row.createdAt)}
              </td>
              <td className="px-4 py-3">
                <span className={STATUS_STYLE[row.status] ?? 'text-muted'}>
                  {STATUS_LABEL[row.status] ?? row.status}
                </span>
              </td>
              <td className="px-4 py-3 text-right text-muted tabular">{row.attempts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function SyncPage() {
  const entries = useOutboxEntries()
  const summary = useOutboxSummary()

  const cards = [
    { label: 'Menunggu', value: summaryCount(summary.data, 'pending') },
    { label: 'Coba lagi', value: summaryCount(summary.data, 'retry') },
    { label: 'Gagal', value: summaryCount(summary.data, 'failed') },
    { label: 'Terkirim', value: summaryCount(summary.data, 'acked') },
  ]

  return (
    <div className="px-4 py-5 md:px-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Sinkronisasi</h1>
          <p className="mt-0.5 text-sm text-muted">Antrean perubahan lokal menuju server.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
          <CloudOff aria-hidden className="size-3.5" strokeWidth={1.75} />
          Belum aktif
        </span>
      </div>

      <p className="mt-4 rounded-card border border-line bg-surface px-4 py-3 text-sm leading-6 text-muted">
        Semua transaksi tersimpan di perangkat ini dan dicatat ke outbox. Pengiriman ke server
        otomatis belum tersedia; ini masuk tahap F4. Sampai saat itu, jangan hapus data situs.
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-card border border-line bg-surface px-4 py-3">
            <dt className="text-xs text-muted">{card.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular">{card.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 flex items-center gap-2 text-sm text-muted">
        <RefreshCw aria-hidden className="size-4" strokeWidth={1.75} />
        Riwayat outbox terbaru
        {entries.isFetching && <span className="text-xs text-faint">memuat…</span>}
      </div>

      <div className="mt-3">
        {entries.isPending ? (
          <p className="text-sm text-muted">Memuat outbox…</p>
        ) : entries.isError ? (
          <p className="text-sm text-danger">
            {entries.error instanceof Error ? entries.error.message : 'Gagal memuat outbox'}
          </p>
        ) : (
          <OutboxTable rows={entries.data ?? []} />
        )}
      </div>
    </div>
  )
}
