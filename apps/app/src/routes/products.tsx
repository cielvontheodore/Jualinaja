import type { CatalogProduct } from '@jualinaja/db'
import { Archive, FileUp, Pencil, Plus, Printer, Search } from 'lucide-react'
import { useState } from 'react'
import { ImportProductsDialog } from '../components/import-products-dialog'
import { LabelDialog } from '../components/label-dialog'
import { Modal } from '../components/modal'
import { ProductDialog } from '../components/product-dialog'
import { formatQty, formatRupiah } from '../lib/format'
import { useArchiveProduct, useCatalogData } from '../lib/queries'
import { SESSION } from '../lib/session'

function hasBarcode(product: CatalogProduct): boolean {
  return product.barcode !== null || product.variants.some((variant) => variant.barcode)
}

export function ProductsPage() {
  const catalog = useCatalogData()
  const archive = useArchiveProduct()
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogProduct | null>(null)
  const [labelProduct, setLabelProduct] = useState<CatalogProduct | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<CatalogProduct | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const products = catalog.data?.products ?? []
  const categories = catalog.data?.categories ?? []
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? products.filter(
        (product) =>
          product.name.toLowerCase().includes(needle) ||
          product.sku?.toLowerCase().includes(needle) ||
          product.barcode?.toLowerCase().includes(needle),
      )
    : products

  function openCreate() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(product: CatalogProduct) {
    setEditing(product)
    setFormOpen(true)
  }

  async function handleArchive() {
    if (!archiveTarget) return
    setError(null)
    try {
      await archive.mutateAsync({
        id: archiveTarget.id,
        businessId: SESSION.businessId,
        baseVersion: archiveTarget.version,
        userId: SESSION.userId,
      })
      setNotice(`Produk "${archiveTarget.name}" dinonaktifkan.`)
      setArchiveTarget(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menonaktifkan produk')
    }
  }

  return (
    <div className="px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Produk</h1>
          <p className="mt-0.5 text-sm text-muted">
            Kelola katalog, harga, barcode, dan label untuk perangkat ini.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted"
          >
            <FileUp aria-hidden className="size-4" strokeWidth={1.75} />
            Impor CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            <Plus aria-hidden className="size-4" strokeWidth={2} />
            Tambah produk
          </button>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="mt-4 rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong"
        >
          {notice}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">Cari produk</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
            strokeWidth={1.75}
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama, SKU, atau barcode"
            className="h-10 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </label>
        <span className="text-xs text-muted tabular">{visible.length} produk</span>
      </div>

      {catalog.isPending ? (
        <p className="mt-8 text-sm text-muted">Memuat produk…</p>
      ) : catalog.isError ? (
        <p className="mt-8 text-sm text-danger">Gagal memuat produk dari database lokal.</p>
      ) : visible.length === 0 ? (
        <div className="mt-6 rounded-card border border-dashed border-line-strong px-4 py-12 text-center">
          <p className="text-sm font-medium">
            {products.length === 0 ? 'Belum ada produk' : 'Produk tidak ditemukan'}
          </p>
          <p className="mt-1 text-sm text-muted">
            {products.length === 0
              ? 'Tambahkan produk pertama untuk mulai berjualan.'
              : 'Coba kata kunci lain.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Produk</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Kode</th>
                <th className="px-4 py-2.5 text-right font-medium">Harga</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Stok</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((product) => (
                <tr key={product.id}>
                  <td className="px-4 py-3">
                    <span className="font-medium">{product.name}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {product.categoryName ?? 'Tanpa kategori'}
                      {product.variants.length > 0 ? ` · ${product.variants.length} varian` : ''}
                    </span>
                  </td>
                  <td className="hidden px-4 py-3 text-xs text-muted md:table-cell">
                    <span className="block">{product.sku ?? '—'}</span>
                    <span className="block tabular">{product.barcode ?? 'Tanpa barcode'}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular">
                    {formatRupiah(product.price)}
                  </td>
                  <td className="hidden px-4 py-3 text-right text-muted tabular sm:table-cell">
                    {product.trackStock ? `${formatQty(product.stock)} ${product.unit}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setLabelProduct(product)}
                        aria-label={`Label ${product.name}`}
                        className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:bg-surface-muted hover:text-ink disabled:opacity-40"
                        disabled={!hasBarcode(product)}
                        title={hasBarcode(product) ? 'Cetak label' : 'Belum ada barcode'}
                      >
                        <Printer aria-hidden className="size-4" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(product)}
                        aria-label={`Edit ${product.name}`}
                        className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:bg-surface-muted hover:text-ink"
                      >
                        <Pencil aria-hidden className="size-4" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null)
                          setArchiveTarget(product)
                        }}
                        aria-label={`Nonaktifkan ${product.name}`}
                        className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:bg-danger-soft hover:text-danger"
                      >
                        <Archive aria-hidden className="size-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ProductDialog
        open={formOpen}
        product={editing}
        products={products}
        categories={categories}
        onClose={() => setFormOpen(false)}
        onSaved={(message) => {
          setFormOpen(false)
          setEditing(null)
          setNotice(message)
        }}
      />

      <LabelDialog product={labelProduct} onClose={() => setLabelProduct(null)} />

      <ImportProductsDialog
        open={importOpen}
        categories={categories}
        onClose={() => setImportOpen(false)}
        onImported={(message) => {
          setImportOpen(false)
          setNotice(message)
        }}
      />

      <Modal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="Nonaktifkan produk"
        description={archiveTarget?.name}
      >
        <div className="space-y-4 px-4 py-4">
          <p className="text-sm leading-6 text-muted">
            Produk akan disembunyikan dari kasir, tetapi riwayat transaksi tetap tersimpan. Tindakan
            ini tidak menghapus data.
          </p>
          {error && (
            <p
              role="alert"
              className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleArchive()}
              disabled={archive.isPending}
              className="h-11 flex-1 rounded-control bg-danger text-sm font-semibold text-surface hover:bg-danger/90 disabled:opacity-60"
            >
              {archive.isPending ? 'Memproses…' : 'Nonaktifkan'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
