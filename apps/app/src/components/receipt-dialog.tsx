import { renderReceiptText } from '@jualinaja/printing'
import { Download, MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatDateTime, formatRupiah } from '../lib/format'
import { printReceipt } from '../lib/printer'
import { useOrderDetail, useOutletSettings, usePrinterConfig } from '../lib/queries'
import { toReceiptDocument } from '../lib/receipt'
import { Modal } from './modal'

interface ReceiptDialogProps {
  readonly orderId: string | null
  readonly onClose: () => void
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
  const outlet = useOutletSettings()
  const receipt = order ? toReceiptDocument(order, outlet.data?.receiptSettings ?? null) : null
  const printerConfig = usePrinterConfig()
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)
  const printRef = useRef<HTMLDivElement>(null)

  const whatsappHref = receipt
    ? `https://wa.me/?text=${encodeURIComponent(renderReceiptText(receipt, 58))}`
    : undefined

  async function handlePrint() {
    if (!receipt) return
    setPrintError(null)

    const config = printerConfig.data
    if (!config || config.connection === 'html') {
      window.print()
      return
    }

    setPrinting(true)
    try {
      await printReceipt(receipt, config)
    } catch (error) {
      setPrintError(
        error instanceof Error
          ? error.message
          : 'Printer gagal mencetak. Periksa koneksi di Pengaturan.',
      )
    } finally {
      setPrinting(false)
    }
  }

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
      description={receipt ? `Transaksi ${receipt.meta.number}` : undefined}
      className="sm:max-w-md"
    >
      <div className="overflow-y-auto bg-paper px-4 py-5">
        {detail.isPending ? (
          <p className="py-10 text-center text-sm text-muted">Memuat struk…</p>
        ) : detail.isError ? (
          <p className="py-10 text-center text-sm text-danger">
            {detail.error instanceof Error ? detail.error.message : 'Struk gagal dimuat'}
          </p>
        ) : receipt ? (
          <article
            ref={printRef}
            className="receipt-print mx-auto w-full max-w-[302px] rounded-card border border-line bg-white px-5 py-5 font-mono text-[12px] leading-5 text-ink shadow-soft"
          >
            {receipt.status === 'voided' && (
              <p className="mb-4 border-y border-danger/40 py-2 text-center text-[11px] font-bold tracking-wider text-danger">
                TRANSAKSI DIBATALKAN
              </p>
            )}

            {receipt.status === 'refund' && (
              <p className="mb-4 border-y border-warning/40 py-2 text-center text-[11px] font-bold tracking-wider text-warning">
                TRANSAKSI DIREFUND
              </p>
            )}

            {receipt.copyLabel && (
              <p className="mb-4 text-center text-[11px] font-bold tracking-wider">
                {receipt.copyLabel}
              </p>
            )}

            <header className="text-center">
              <h3 className="text-[15px] font-bold tracking-tight">{receipt.store.name}</h3>
              {receipt.store.address && (
                <p className="mt-0.5 text-[11px] text-muted">{receipt.store.address}</p>
              )}
            </header>

            <div className="receipt-rule my-3" />

            <dl className="space-y-0.5 text-[11px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">No. struk</dt>
                <dd className="tabular">{receipt.meta.number}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Waktu</dt>
                <dd className="tabular">{formatDateTime(receipt.meta.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Kasir</dt>
                <dd>{receipt.meta.cashier}</dd>
              </div>
            </dl>

            <div className="receipt-rule my-3" />

            <ul className="space-y-2.5">
              {receipt.items.map((item) => (
                <li key={item.id}>
                  <p className="font-medium leading-5">{item.name}</p>
                  <div className="flex items-baseline justify-between gap-3 text-[11px]">
                    <span className="text-muted tabular">
                      {item.qty} × {formatRupiah(item.unitPrice)}
                    </span>
                    <span className="tabular">{formatRupiah(item.lineSubtotal)}</span>
                  </div>
                  {(item.discountAmount ?? 0) > 0 && (
                    <div className="flex items-baseline justify-between gap-3 text-[11px]">
                      <span className="text-muted">Diskon item</span>
                      <span className="tabular">−{formatRupiah(item.discountAmount ?? 0)}</span>
                    </div>
                  )}
                  {item.note && <p className="mt-0.5 text-[11px] text-muted">* {item.note}</p>}
                </li>
              ))}
            </ul>

            <div className="receipt-rule my-3" />

            <dl className="space-y-1">
              <ReceiptRow label="Subtotal" value={formatRupiah(receipt.totals.subtotal)} />
              {receipt.totals.itemDiscountTotal > 0 && (
                <ReceiptRow
                  label="Diskon item"
                  value={`−${formatRupiah(receipt.totals.itemDiscountTotal)}`}
                />
              )}
              {receipt.totals.orderDiscountTotal > 0 && (
                <ReceiptRow
                  label="Diskon pesanan"
                  value={`−${formatRupiah(receipt.totals.orderDiscountTotal)}`}
                />
              )}
              {receipt.totals.taxTotal > 0 && (
                <ReceiptRow label="Pajak" value={formatRupiah(receipt.totals.taxTotal)} />
              )}
              {receipt.totals.serviceCharge > 0 && (
                <ReceiptRow label="Layanan" value={formatRupiah(receipt.totals.serviceCharge)} />
              )}
              {receipt.totals.rounding !== 0 && (
                <ReceiptRow label="Pembulatan" value={formatRupiah(receipt.totals.rounding)} />
              )}
            </dl>

            <div className="my-2 border-t border-line-strong" />

            <ReceiptRow label="TOTAL" value={formatRupiah(receipt.totals.total)} strong />

            <div className="receipt-rule my-3" />

            <dl className="space-y-1">
              {receipt.payments.map((payment) => (
                <div key={payment.id}>
                  <ReceiptRow label={payment.method} value={formatRupiah(payment.tendered)} />
                  {payment.reference && (
                    <p className="text-[10px] text-muted tabular">Ref: {payment.reference}</p>
                  )}
                </div>
              ))}
              {receipt.changeDue > 0 && (
                <ReceiptRow label="Kembalian" value={formatRupiah(receipt.changeDue)} strong />
              )}
            </dl>

            <div className="receipt-rule my-3" />

            <footer className="text-center text-[11px] leading-5 text-muted">
              {(receipt.footer ?? ['Terima kasih']).map((line, index) => (
                <p key={line} className={index === 0 ? 'font-medium text-ink' : undefined}>
                  {line}
                </p>
              ))}
            </footer>
          </article>
        ) : null}
      </div>

      <div className="border-t border-line px-4 py-3 no-print">
        {printError && (
          <p
            role="status"
            className="mb-2 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {printError}
          </p>
        )}
        {receipt && (
          <div className="mb-2 grid grid-cols-2 gap-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              <MessageCircle aria-hidden className="size-4" strokeWidth={1.75} />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              title="Pilih Simpan sebagai PDF di dialog cetak"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              <Download aria-hidden className="size-4" strokeWidth={1.75} />
              Simpan PDF
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={!receipt || printing}
            className="h-11 flex-[1.3] rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            {printing ? 'Mencetak…' : 'Cetak struk'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
