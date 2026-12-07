import { Link } from '@tanstack/react-router'
import { ReceiptText, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { ReceiptDialog } from '../components/receipt-dialog'
import { RefundDialog, type RefundTarget } from '../components/refund-dialog'
import { VoidDialog, type VoidTarget } from '../components/void-dialog'
import { formatDateTime, formatRupiah } from '../lib/format'
import { useRecentOrders } from '../lib/queries'

const STATUS_LABEL: Record<string, string> = {
  completed: 'Selesai',
  paid: 'Dibayar',
  voided: 'Void',
  draft: 'Draf',
  held: 'Ditahan',
  awaiting_payment: 'Menunggu bayar',
}

function orderStatusLabel(status: string, refundTotal: number, total: number): string {
  if (status === 'voided') return 'Void'
  if (refundTotal > 0) return refundTotal >= total ? 'Refund' : 'Refund sebagian'
  return STATUS_LABEL[status] ?? status
}

export function HistoryPage() {
  const orders = useRecentOrders()
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null)
  const [voidOrder, setVoidOrder] = useState<VoidTarget | null>(null)
  const [refundOrder, setRefundOrder] = useState<RefundTarget | null>(null)

  return (
    <div className="px-4 py-5 md:px-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Riwayat transaksi</h1>
          <p className="mt-0.5 text-sm text-muted">Transaksi terakhir dari database lokal.</p>
        </div>
        <Link
          to="/"
          className="rounded-control border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-surface-muted"
        >
          Kembali ke kasir
        </Link>
      </div>

      {orders.isPending ? (
        <p className="mt-10 text-sm text-muted">Memuat transaksi…</p>
      ) : orders.isError ? (
        <p className="mt-10 text-sm text-danger">
          {orders.error instanceof Error ? orders.error.message : 'Gagal memuat transaksi'}
        </p>
      ) : orders.data && orders.data.length > 0 ? (
        <div className="mt-5 overflow-hidden rounded-card border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nomor</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Waktu</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.data.map((order) => {
                const hasRefund = order.refundTotal > 0
                const fullyRefunded = hasRefund && order.refundTotal >= order.total
                const canRefund =
                  (order.status === 'completed' || order.status === 'paid') && !fullyRefunded
                return (
                  <tr
                    key={order.id}
                    className="cursor-pointer transition-colors hover:bg-accent-soft/30"
                    onClick={() => setReceiptOrderId(order.id)}
                  >
                    <td className="px-4 py-3">
                      <span
                        className={
                          order.status === 'voided'
                            ? 'font-medium text-muted line-through tabular'
                            : 'font-medium tabular'
                        }
                      >
                        {order.number}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted sm:hidden tabular">
                        {formatDateTime(order.clientCreatedAt)}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-muted tabular sm:table-cell">
                      {formatDateTime(order.clientCreatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          order.status === 'voided'
                            ? 'inline-flex items-center gap-1.5 text-xs text-danger'
                            : hasRefund
                              ? 'inline-flex items-center gap-1.5 text-xs text-warning'
                              : 'inline-flex items-center gap-1.5 text-xs text-muted'
                        }
                      >
                        {hasRefund ? (
                          <RotateCcw aria-hidden className="size-3.5" strokeWidth={1.75} />
                        ) : (
                          <ReceiptText aria-hidden className="size-3.5" strokeWidth={1.75} />
                        )}
                        {orderStatusLabel(order.status, order.refundTotal, order.total)}
                      </span>
                    </td>
                    <td
                      className={
                        order.status === 'voided'
                          ? 'px-4 py-3 text-right font-medium text-muted line-through tabular'
                          : 'px-4 py-3 text-right font-medium tabular'
                      }
                    >
                      {formatRupiah(order.total)}
                      {hasRefund && (
                        <span className="mt-0.5 block text-xs font-normal text-warning tabular">
                          −{formatRupiah(order.refundTotal)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {canRefund && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation()
                              setRefundOrder(order)
                            }}
                            className="rounded-control px-2 py-1 text-xs font-medium text-accent-strong transition-colors hover:bg-accent-soft"
                          >
                            Refund
                          </button>
                        )}
                        {(order.status === 'completed' || order.status === 'paid') &&
                          !hasRefund && (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                setVoidOrder(order)
                              }}
                              className="rounded-control px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
                            >
                              Void
                            </button>
                          )}
                        {!canRefund && !hasRefund && <span className="text-xs text-faint">—</span>}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-10 rounded-card border border-dashed border-line-strong px-4 py-12 text-center">
          <p className="text-sm font-medium">Belum ada transaksi</p>
          <p className="mt-1 text-sm text-muted">Transaksi selesai akan muncul di sini.</p>
          <Link
            to="/"
            className="mt-4 inline-flex rounded-control bg-accent px-3 py-2 text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            Mulai jualan
          </Link>
        </div>
      )}

      <ReceiptDialog orderId={receiptOrderId} onClose={() => setReceiptOrderId(null)} />
      <VoidDialog order={voidOrder} onClose={() => setVoidOrder(null)} />
      <RefundDialog order={refundOrder} onClose={() => setRefundOrder(null)} />
    </div>
  )
}
