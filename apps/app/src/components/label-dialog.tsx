import type { CatalogProduct } from '@jualinaja/db'
import JsBarcode from 'jsbarcode'
import { Printer, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { barcodeFormat } from '../lib/barcode'
import { formatRupiah } from '../lib/format'
import { BarcodeSvg } from './barcode-svg'
import { Modal } from './modal'

interface LabelDialogProps {
  readonly product: CatalogProduct | null
  readonly onClose: () => void
}

interface LabelOption {
  readonly key: string
  readonly label: string
  readonly title: string
  readonly value: string
  readonly price: number
}

const MAX_LABELS = 65

function safeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'barcode'
}

export function LabelDialog({ product, onClose }: LabelDialogProps) {
  const [selected, setSelected] = useState(0)
  const [quantity, setQuantity] = useState('1')

  const options = useMemo<LabelOption[]>(() => {
    if (!product) return []
    const list: LabelOption[] = []
    if (product.barcode) {
      list.push({
        key: 'product',
        label: 'Produk',
        title: product.name,
        value: product.barcode,
        price: product.price,
      })
    }
    for (const variant of product.variants) {
      if (!variant.barcode) continue
      list.push({
        key: variant.id,
        label: `Varian ${variant.name}`,
        title: `${product.name} ${variant.name}`,
        value: variant.barcode,
        price: variant.price,
      })
    }
    return list
  }, [product])

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset pilihan saat produk berubah
  useEffect(() => {
    setSelected(0)
    setQuantity('1')
  }, [product])

  const isOpen = product !== null

  useEffect(() => {
    if (!isOpen) return
    const style = document.createElement('style')
    style.textContent = '@media print { @page { size: A4 portrait; margin: 8mm; } }'
    document.head.append(style)
    return () => style.remove()
  }, [isOpen])

  const option = options[selected]
  const count = Math.min(MAX_LABELS, Math.max(1, Math.trunc(Number.parseInt(quantity, 10) || 1)))
  const labelIds = useMemo(
    () => Array.from({ length: count }, (_, index) => `${option?.value ?? 'label'}-${index}`),
    [count, option?.value],
  )

  function handleDownload() {
    if (!option) return
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    JsBarcode(svg, option.value, {
      format: barcodeFormat(option.value),
      displayValue: true,
      height: 48,
      width: 1.6,
      fontSize: 12,
      margin: 4,
      background: '#ffffff',
      lineColor: '#000000',
    })
    const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${safeFileName(option.value)}.svg`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Modal
      open={product !== null}
      onClose={onClose}
      title="Label barcode"
      description={product?.name}
      className="sm:max-w-3xl"
    >
      <div className="space-y-4 overflow-y-auto px-4 py-4">
        {options.length === 0 ? (
          <p className="rounded-control border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
            Produk ini belum punya barcode. Edit produk untuk menambahkan atau membuat barcode
            otomatis.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              <label className="block">
                <span className="text-xs font-medium text-muted">Barcode</span>
                <select
                  value={selected}
                  onChange={(event) => setSelected(Number(event.target.value))}
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                >
                  {options.map((item, index) => (
                    <option key={item.key} value={index}>
                      {item.label} — {item.value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Jumlah label</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_LABELS}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="rounded-card border border-line bg-surface-muted px-3 py-3">
              <div className="label-sheet mx-auto">
                {labelIds.map((labelId) => (
                  <div key={labelId} className="label-card">
                    <p className="label-name">{option?.title ?? product?.name}</p>
                    {option && <BarcodeSvg value={option.value} className="label-barcode" />}
                    <p className="label-price">{formatRupiah(option?.price ?? 0)}</p>
                  </div>
                ))}
              </div>
            </div>

            <p className="text-xs leading-5 text-muted">
              Kertas A4, 5 kolom × 13 baris (maksimal 65 label per halaman). Cetak dengan skala 100%
              agar ukuran label tetap 38 × 21 mm.
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 no-print">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
        >
          <X aria-hidden className="size-4" strokeWidth={1.75} />
          Tutup
        </button>
        {options.length > 0 && (
          <>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              Unduh SVG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-11 flex-[1.3] items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong"
            >
              <Printer aria-hidden className="size-4" strokeWidth={1.75} />
              Cetak label
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
