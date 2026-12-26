import { deleteSyncConflict } from '@jualinaja/db'
import { useQueryClient } from '@tanstack/react-query'
import { Cloud, CloudOff, RefreshCw, Unplug } from 'lucide-react'
import { useState } from 'react'
import { ConnectPanel } from '../components/connect-panel'
import { PairingPanel } from '../components/pairing-panel'
import { useSync } from '../components/sync-provider'
import { getDatabase } from '../db'
import { formatDateTime } from '../lib/format'
import {
  type OutboxRow,
  useOutboxEntries,
  useOutboxSummary,
  useSyncConflicts,
} from '../lib/queries'
import { clearStoredSession, SESSION } from '../lib/session'
import { clearSyncConfig, loadSyncConfig } from '../lib/sync/config'
import { resolveConflictFromServer } from '../lib/sync/resolve'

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

function ConflictList() {
  const conflicts = useSyncConflicts()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleResolve(id: string) {
    setBusy(id)
    setError(null)
    try {
      await resolveConflictFromServer(id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sync', 'conflicts'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
      ])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat versi server')
    } finally {
      setBusy(null)
    }
  }

  async function handleIgnore(id: string) {
    setBusy(id)
    setError(null)
    try {
      const database = await getDatabase()
      await deleteSyncConflict(database, id)
      await queryClient.invalidateQueries({ queryKey: ['sync', 'conflicts'] })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menghapus konflik')
    } finally {
      setBusy(null)
    }
  }

  if (conflicts.isPending) return null
  if (!conflicts.data || conflicts.data.length === 0) return null

  return (
    <section className="mt-5">
      <h2 className="text-sm font-semibold">Konflik sinkronisasi</h2>
      <p className="mt-0.5 text-xs text-muted">
        Perubahan ini tidak diterapkan otomatis. Data lokal tetap aman.
      </p>
      {error && (
        <p
          role="alert"
          className="mt-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
        >
          {error}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {conflicts.data.map((conflict) => (
          <li
            key={conflict.id}
            className="rounded-card border border-warning/30 bg-warning-soft px-4 py-3"
          >
            <p className="text-sm font-medium text-warning">
              {conflict.entity} · {conflict.code}
            </p>
            {conflict.message && <p className="mt-0.5 text-xs text-warning">{conflict.message}</p>}
            <p className="mt-1 text-[11px] text-muted tabular">
              Mutation {conflict.mutationId} · {formatDateTime(conflict.createdAt)}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {conflict.entity === 'product' && (
                <button
                  type="button"
                  onClick={() => void handleResolve(conflict.id)}
                  disabled={busy !== null}
                  className="rounded-control bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-60"
                >
                  {busy === conflict.id ? 'Memuat…' : 'Gunakan versi server'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleIgnore(conflict.id)}
                disabled={busy !== null}
                className="rounded-control px-3 py-1.5 text-xs font-medium text-warning hover:bg-warning-soft/70 disabled:opacity-60"
              >
                Abaikan
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function SyncPage() {
  const config = loadSyncConfig()
  const entries = useOutboxEntries()
  const summary = useOutboxSummary()
  const sync = useSync()

  const cards = [
    { label: 'Menunggu', value: summaryCount(summary.data, 'pending') },
    { label: 'Coba lagi', value: summaryCount(summary.data, 'retry') },
    { label: 'Gagal', value: summaryCount(summary.data, 'failed') },
    { label: 'Terkirim', value: summaryCount(summary.data, 'acked') },
  ]

  function handleForget() {
    const ok = window.confirm(
      'Lupakan perangkat ini? Data lokal tetap ada, tetapi sync berhenti sampai pairing ulang.',
    )
    if (!ok) return
    clearSyncConfig()
    clearStoredSession()
    window.location.reload()
  }

  return (
    <div className="max-w-4xl px-4 py-5 md:px-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Sinkronisasi</h1>
          <p className="mt-0.5 text-sm text-muted">Antrean perubahan lokal dan server.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
          {config ? (
            <Cloud aria-hidden className="size-3.5" strokeWidth={1.75} />
          ) : (
            <CloudOff aria-hidden className="size-3.5" strokeWidth={1.75} />
          )}
          {config ? 'Terhubung' : 'Belum aktif'}
        </span>
      </div>

      {config ? (
        <>
          <section className="mt-4 rounded-card border border-line bg-surface px-4 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{config.deviceName}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {config.businessId.slice(-6)} · outlet {config.outletId.slice(-6)}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Terakhir sync:{' '}
                  {config.lastSyncAt ? formatDateTime(config.lastSyncAt) : 'belum pernah'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void sync.syncNow()}
                  disabled={sync.running}
                  className="inline-flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
                >
                  <RefreshCw
                    aria-hidden
                    className={sync.running ? 'size-4 animate-spin' : 'size-4'}
                    strokeWidth={1.75}
                  />
                  {sync.running ? 'Menyinkron…' : 'Sinkron sekarang'}
                </button>
                <button
                  type="button"
                  onClick={handleForget}
                  className="inline-flex size-10 items-center justify-center rounded-control border border-line bg-surface text-muted hover:bg-danger-soft hover:text-danger"
                  aria-label="Lupakan perangkat"
                  title="Lupakan perangkat"
                >
                  <Unplug aria-hidden className="size-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            {sync.lastResult?.error && (
              <p
                role="status"
                className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
              >
                {sync.lastResult.error}
              </p>
            )}
            {sync.lastResult && !sync.lastResult.error && !sync.lastResult.skipped && (
              <p className="mt-3 text-xs text-muted">
                {sync.lastResult.pushed} terkirim · {sync.lastResult.pulled} diterima
                {sync.lastResult.conflicts > 0 ? ` · ${sync.lastResult.conflicts} konflik` : ''}
              </p>
            )}
          </section>
          {(SESSION.role === 'owner' || SESSION.role === 'admin') && (
            <PairingPanel config={config} />
          )}
        </>
      ) : (
        <ConnectPanel />
      )}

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

      <ConflictList />
    </div>
  )
}
