import type { CatalogCategory } from '@jualinaja/db'
import { FileUp, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useCreateProduct } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

interface ImportProductsDialogProps {
  readonly open: boolean
  readonly categories: readonly CatalogCategory[]
  readonly onClose: () => void
  readonly onImported: (message: string) => void
}

interface ParsedRow {
  readonly line: number
  readonly name: string
  readonly sku: string | null
  readonly barcode: string | null
  readonly unit: string
  readonly sellPrice: number
  readonly costPrice: number
  readonly stock: number
  readonly categoryId: string | null
  readonly error: string | null
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      continue
    }
    if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      continue
    }
    if (char === '\r') continue
    field += char
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0))
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_')
}

function parseMoney(value: string): number {
  const digits = value.replace(/[^\d]/g, '')
  return digits.length === 0 ? 0 : Number(digits)
}

function parseRows(text: string, categories: readonly CatalogCategory[]): ParsedRow[] {
  const table = parseCsv(text)
  const header = table[0]
  if (!header) return []
  const columns = header.map(normalizeHeader)
  const indexOf = (name: string) => columns.indexOf(name)

  const nameIndex = indexOf('nama')
  if (nameIndex === -1) {
    throw new Error('Kolom "nama" wajib ada di baris pertama CSV')
  }

  const categoryByName = new Map(
    categories.map((category) => [category.name.toLowerCase(), category.id]),
  )

  return table.slice(1).map((cells, rowIndex) => {
    const get = (name: string) => {
      const index = indexOf(name)
      return index === -1 ? '' : (cells[index] ?? '').trim()
    }
    const name = get('nama')
    const sellPrice = parseMoney(get('harga_jual'))
    const costPrice = parseMoney(get('harga_modal'))
    const stockText = get('stok')
    const stock = stockText.length === 0 ? 0 : Number.parseFloat(stockText.replace(',', '.'))

    let error: string | null = null
    if (name.length === 0) error = 'Nama kosong'
    else if (!Number.isFinite(stock) || stock < 0) error = 'Stok tidak valid'

    return {
      line: rowIndex + 2,
      name,
      sku: get('sku') || null,
      barcode: get('barcode') || null,
      unit: get('satuan') || 'pcs',
      sellPrice,
      costPrice,
      stock: Number.isFinite(stock) ? stock : 0,
      categoryId: categoryByName.get(get('kategori').toLowerCase()) ?? null,
      error,
    }
  })
}

export function ImportProductsDialog({
  open,
  categories,
  onClose,
  onImported,
}: ImportProductsDialogProps) {
  const createProduct = useCreateProduct()
  const [rows, setRows] = useState<ParsedRow[]>([])
  const [fileName, setFileName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const validRows = rows.filter((row) => row.error === null)
  const invalidRows = rows.length - validRows.length

  function reset() {
    setRows([])
    setFileName(null)
    setError(null)
    setImporting(false)
  }

  function handleTemplate() {
    const template =
      'nama,sku,barcode,satuan,harga_jual,harga_modal,stok,kategori\n' +
      'Baju Nevada,NV-01,2001234567893,pcs,85000,55000,10,\n'
    const blob = new Blob([`\uFEFF${template}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'template-produk.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      const text = await file.text()
      setRows(parseRows(text, categories))
      setFileName(file.name)
    } catch (cause) {
      setRows([])
      setError(cause instanceof Error ? cause.message : 'Gagal membaca CSV')
    }
  }

  async function handleImport() {
    setImporting(true)
    setError(null)
    let imported = 0
    const failures: string[] = []

    for (const row of validRows) {
      try {
        await createProduct.mutateAsync({
          businessId: SESSION.businessId,
          outletId: SESSION.outletId,
          categoryId: row.categoryId,
          name: row.name,
          sku: row.sku,
          barcode: row.barcode,
          unit: row.unit,
          sellPrice: row.sellPrice,
          costPrice: row.costPrice,
          initialStock: row.stock,
          userId: SESSION.userId,
        })
        imported += 1
      } catch (cause) {
        failures.push(`${row.line}: ${cause instanceof Error ? cause.message : 'gagal'}`)
      }
    }

    setImporting(false)
    if (failures.length > 0) {
      setError(
        `${imported} produk masuk, ${failures.length} gagal. ${failures.slice(0, 3).join('; ')}`,
      )
      return
    }
    onImported(`${imported} produk diimpor.`)
    reset()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        reset()
        onClose()
      }}
      title="Impor produk CSV"
      className="sm:max-w-2xl"
    >
      <div className="space-y-4 px-4 py-4">
        <div className="rounded-control border border-line bg-surface-muted px-3 py-3 text-xs leading-5 text-muted">
          Kolom:{' '}
          <span className="font-mono">
            nama, sku, barcode, satuan, harga_jual, harga_modal, stok, kategori
          </span>
          . Baris pertama harus header. Kategori dicocokkan berdasarkan nama.
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted">
            <FileUp aria-hidden className="size-4" strokeWidth={1.75} />
            Pilih file CSV
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="File CSV produk"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                void handleFile(file)
              }}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={handleTemplate}
            className="inline-flex h-10 items-center rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted"
          >
            Unduh template
          </button>
        </div>

        {fileName && (
          <p className="text-xs text-muted">
            {fileName} · {rows.length} baris · {validRows.length} siap diimpor
            {invalidRows > 0 ? ` · ${invalidRows} bermasalah` : ''}
          </p>
        )}

        {rows.length > 0 && (
          <div className="max-h-56 overflow-auto rounded-control border border-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-surface-muted text-muted">
                <tr>
                  <th className="px-3 py-2">Baris</th>
                  <th className="px-3 py-2">Nama</th>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2 text-right">Harga</th>
                  <th className="px-3 py-2 text-right">Stok</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.line}>
                    <td className="px-3 py-1.5 text-muted tabular">{row.line}</td>
                    <td className="px-3 py-1.5">{row.name || '—'}</td>
                    <td className="px-3 py-1.5 text-muted">{row.sku ?? '—'}</td>
                    <td className="px-3 py-1.5 text-right tabular">{row.sellPrice}</td>
                    <td className="px-3 py-1.5 text-right tabular">{row.stock}</td>
                    <td
                      className={
                        row.error ? 'px-3 py-1.5 text-danger' : 'px-3 py-1.5 text-accent-strong'
                      }
                    >
                      {row.error ?? 'Siap'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2 border-t border-line pt-4">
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
            onClick={() => void handleImport()}
            disabled={importing || validRows.length === 0}
            className="inline-flex h-11 flex-[1.3] items-center justify-center gap-2 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            {importing && (
              <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
            )}
            {importing ? 'Mengimpor…' : `Impor ${validRows.length} produk`}
          </button>
        </div>
      </div>
    </Modal>
  )
}
