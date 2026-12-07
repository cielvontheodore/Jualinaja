import { useEffect, useRef } from 'react'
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

function ReceiptRow({
  label,
  value,
  strong = false,
}: {
  readonly label: string
  readonly value: string
  readonly strong?: boolean
}) {
  return (
    <div
      className={
        strong
          ? 'flex items-baseline justify-between gap-3 text-[13px] font-semibold'
          : 'flex items-baseline justify-between gap-3'
      }
    >
      <dt>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  )
}

export function ReceiptDialog({ orderId, onClose }: ReceiptDialogProps) {
  const detail = useOrderDetail(orderId)
  const order = detail.data
  const printRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = printRef.current
    if (!order || !node) return
    const heightMm = Math.ceil((node.scrollHeight * 25.4) / 96) + 8
    const style = document.createElement('style')
    style.textContent = `@media print { @page { size: 80mm ${heightMm}mm; margin: 3mm; } }`
    document.head.append(style)
    return () => style.remove()
  }, [order])

  return (
    <Modal
      open={orderId !== null}
      onClose={onClose}
      title="Struk"
      description={order ? `Transaksi ${order.number}` : undefined}
      className="sm:max-w-md"
    >
      <div className="overflow-y-auto bg-paper px-4 py-5">
        {detail.isPending ? (
          <p className="py-10 text-center text-sm text-muted">Memuat struk…</p>
        ) : detail.isError ? (
          <p className="py-10 text-center text-sm text-danger">
            {detail.error instanceof Error ? detail.error.message : 'Struk gagal dimuat'}
          </p>
        ) : order ? (
          <article
            ref={printRef}
            className="receipt-print mx-auto w-full max-w-[302px] rounded-card border border-line bg-white px-5 py-5 font-mono text-[12px] leading-5 text-ink shadow-soft"
          >
            {order.status === 'voided' && (
              <p className="mb-4 border-y border-danger/40 py-2 text-center text-[11px] font-bold tracking-wider text-danger">
                TRANSAKSI DIBATALKAN
              </p>
            )}

            <header className="text-center">
              <h3 className="text-[15px] font-bold tracking-tight">{SESSION.outletName}</h3>
              <p className="mt-0.5 text-[11px] text-muted">{SESSION.outletAddress}</p>
            </header>

            <div className="receipt-rule my-3" />

            <dl className="space-y-0.5 text-[11px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">No. struk</dt>
                <dd className="tabular">{order.number}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Waktu</dt>
                <dd className="tabular">{formatDateTime(order.clientCreatedAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Kasir</dt>
                <dd>{SESSION.cashierName}</dd>
              </div>
            </dl>

            <div className="receipt-rule my-3" />

            <ul className="space-y-2.5">
              {order.items.map((item) => (
                <li key={item.id}>
                  <p className="font-medium leading-5">{item.name}</p>
                  <div className="flex items-baseline justify-between gap-3 text-[11px]">
                    <span className="text-muted tabular">
                      {item.qty} × {formatRupiah(item.unitPrice)}
                    </span>
                    <span className="tabular">{formatRupiah(item.lineSubtotal)}</span>
                  </div>
                  {item.discountAmount > 0 && (
                    <div className="flex items-baseline justify-between gap-3 text-[11px]">
                      <span className="text-muted">Diskon item</span>
                      <span className="tabular">−{formatRupiah(item.discountAmount)}</span>
                    </div>
                  )}
                  {item.note && <p className="mt-0.5 text-[11px] text-muted">* {item.note}</p>}
                </li>
              ))}
            </ul>

            <div className="receipt-rule my-3" />

            <dl className="space-y-1">
              <ReceiptRow label="Subtotal" value={formatRupiah(order.subtotal)} />
              {order.itemDiscountTotal > 0 && (
                <ReceiptRow
                  label="Diskon item"
                  value={`−${formatRupiah(order.itemDiscountTotal)}`}
                />
              )}
              {order.orderDiscountTotal > 0 && (
                <ReceiptRow
                  label="Diskon pesanan"
                  value={`−${formatRupiah(order.orderDiscountTotal)}`}
                />
              )}
              {order.taxTotal > 0 && (
                <ReceiptRow label="Pajak" value={formatRupiah(order.taxTotal)} />
              )}
              {order.serviceCharge > 0 && (
                <ReceiptRow label="Layanan" value={formatRupiah(order.serviceCharge)} />
              )}
              {order.rounding !== 0 && (
                <ReceiptRow label="Pembulatan" value={formatRupiah(order.rounding)} />
              )}
            </dl>

            <div className="my-2 border-t border-line-strong" />

            <ReceiptRow label="TOTAL" value={formatRupiah(order.total)} strong />

            <div className="receipt-rule my-3" />

            <dl className="space-y-1">
              {order.payments.map((payment) => (
                <ReceiptRow
                  key={payment.id}
                  label={METHOD_LABEL[payment.method] ?? payment.method}
                  value={formatRupiah(payment.tendered)}
                />
              ))}
              {order.changeDue > 0 && (
                <ReceiptRow label="Kembalian" value={formatRupiah(order.changeDue)} strong />
              )}
            </dl>

            <div className="receipt-rule my-3" />

            <footer className="text-center text-[11px] leading-5 text-muted">
              <p className="font-medium text-ink">Terima kasih</p>
              <p>Barang yang sudah dibeli tidak dapat ditukar tanpa struk.</p>
            </footer>
          </article>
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
