import { formatDateTime, formatRupiah } from '../lib/format'
import { useOrderDetail } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

interface ReceiptDialogProps {
  readonly orderId: string | null
  readonly onClose: () => void
}

const METHOD_LABEL: Record<string, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  card: 'Kartu',
  transfer: 'Transfer',
  ewallet: 'E-wallet',
  other: 'Lainnya',
}

export function ReceiptDialog({ orderId, onClose }: ReceiptDialogProps) {
  const detail = useOrderDetail(orderId)
  const order = detail.data

  return (
    <Modal
      open={orderId !== null}
      onClose={onClose}
      title="Struk"
      description={order ? `Transaksi ${order.number}` : undefined}
      wide
    >
      <div className="overflow-y-auto px-4 py-4">
        {detail.isPending ? (
          <p className="py-10 text-center text-sm text-muted">Memuat struk…</p>
        ) : detail.isError ? (
          <p className="py-10 text-center text-sm text-danger">
            {detail.error instanceof Error ? detail.error.message : 'Struk gagal dimuat'}
          </p>
        ) : order ? (
          <div className="mx-auto w-full max-w-[320px] rounded-card border border-line bg-surface p-4 shadow-soft receipt-print">
            <div className="text-center">
              <p className="text-sm font-semibold">{SESSION.outletName}</p>
              <p className="text-[11px] leading-4 text-muted">{SESSION.outletAddress}</p>
              <p className="mt-2 text-[11px] text-muted tabular">{order.number}</p>
              <p className="text-[11px] text-muted tabular">
                {formatDateTime(order.clientCreatedAt)} · {SESSION.cashierName}
              </p>
            </div>

            <div className="receipt-rule my-3" />

            <ul className="space-y-2 text-xs">
              {order.items.map((item) => (
                <li key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 leading-5">{item.name}</p>
                    <p className="shrink-0 tabular">{formatRupiah(item.lineTotal)}</p>
                  </div>
                  <p className="text-[11px] text-muted tabular">
                    {item.qty} × {formatRupiah(item.unitPrice)}
                  </p>
                  {item.note && <p className="text-[11px] text-muted">{item.note}</p>}
                </li>
              ))}
            </ul>

            <div className="receipt-rule my-3" />

            <dl className="space-y-1 text-xs">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="tabular">{formatRupiah(order.subtotal)}</dd>
              </div>
              {order.itemDiscountTotal > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Diskon item</dt>
                  <dd className="tabular">-{formatRupiah(order.itemDiscountTotal)}</dd>
                </div>
              )}
              {order.orderDiscountTotal > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Diskon pesanan</dt>
                  <dd className="tabular">-{formatRupiah(order.orderDiscountTotal)}</dd>
                </div>
              )}
              {order.taxTotal > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Pajak</dt>
                  <dd className="tabular">{formatRupiah(order.taxTotal)}</dd>
                </div>
              )}
              {order.serviceCharge > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Layanan</dt>
                  <dd className="tabular">{formatRupiah(order.serviceCharge)}</dd>
                </div>
              )}
              {order.rounding !== 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Pembulatan</dt>
                  <dd className="tabular">{formatRupiah(order.rounding)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-line-strong pt-2 text-sm font-semibold">
                <dt>Total</dt>
                <dd className="tabular">{formatRupiah(order.total)}</dd>
              </div>
            </dl>

            <div className="receipt-rule my-3" />

            <dl className="space-y-1 text-xs">
              {order.payments.map((payment) => (
                <div key={payment.id} className="flex justify-between">
                  <dt className="text-muted">{METHOD_LABEL[payment.method] ?? payment.method}</dt>
                  <dd className="tabular">{formatRupiah(payment.tendered)}</dd>
                </div>
              ))}
              {order.changeDue > 0 && (
                <div className="flex justify-between font-medium">
                  <dt>Kembalian</dt>
                  <dd className="tabular">{formatRupiah(order.changeDue)}</dd>
                </div>
              )}
            </dl>

            <div className="receipt-rule my-3" />

            <p className="text-center text-[11px] leading-5 text-muted">
              Terima kasih. Barang yang sudah dibeli tidak dapat ditukar tanpa struk.
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex gap-2 border-t border-line px-4 py-3 no-print">
        <button
          type="button"
          onClick={onClose}
          className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
        >
          Tutup
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!order}
          className="h-11 flex-[1.3] rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
        >
          Cetak struk
        </button>
      </div>
    </Modal>
  )
}
