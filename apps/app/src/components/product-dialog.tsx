import type { CatalogCategory, CatalogProduct } from '@jualinaja/db'
import { Wand2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  barcodeError,
  barcodeWarning,
  existingBarcodes,
  generateInternalEan13,
} from '../lib/barcode'
import { useCreateProduct, useUpdateProduct } from '../lib/queries'
import { SESSION } from '../lib/session'
import { Modal } from './modal'

interface ProductDialogProps {
  readonly open: boolean
  readonly product: CatalogProduct | null
  readonly products: readonly CatalogProduct[]
  readonly categories: readonly CatalogCategory[]
  readonly onClose: () => void
  readonly onSaved: (message: string) => void
}

interface TierForm {
  id?: string
  key?: string
  minQty: string
  totalPrice: string
  label: string
}

interface FormState {
  name: string
  categoryId: string
  unit: string
  sellPrice: string
  costPrice: string
  sku: string
  barcode: string
  trackStock: boolean
  taxable: boolean
  lowStockThreshold: string
  initialStock: string
  priceTiers: TierForm[]
}

function emptyForm(): FormState {
  return {
    name: '',
    categoryId: '',
    unit: 'pcs',
    sellPrice: '',
    costPrice: '',
    sku: '',
    barcode: '',
    trackStock: true,
    taxable: true,
    lowStockThreshold: '5',
    initialStock: '0',
    priceTiers: [],
  }
}

function formFrom(product: CatalogProduct): FormState {
  return {
    name: product.name,
    categoryId: product.categoryId ?? '',
    unit: product.unit,
    sellPrice: String(product.price),
    costPrice: String(product.costPrice),
    sku: product.sku ?? '',
    barcode: product.barcode ?? '',
    trackStock: product.trackStock,
    taxable: product.taxRateId !== null,
    lowStockThreshold: String(product.lowStockThreshold),
    initialStock: '0',
    priceTiers: product.priceTiers.map((tier) => ({
      id: tier.id,
      minQty: String(tier.minQty),
      totalPrice: String(tier.totalPrice),
      label: tier.label ?? '',
    })),
  }
}

function parseMoney(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits.length === 0 ? 0 : Number(digits)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Produk gagal disimpan'
}

export function ProductDialog({
  open,
  product,
  products,
  categories,
  onClose,
  onSaved,
}: ProductDialogProps) {
  const createProduct = useCreateProduct()
  const updateProduct = useUpdateProduct()
  const [form, setForm] = useState<FormState>(emptyForm)
  const [error, setError] = useState<string | null>(null)
  const pending = createProduct.isPending || updateProduct.isPending

  useEffect(() => {
    if (!open) return
    setForm(product ? formFrom(product) : emptyForm())
    setError(null)
  }, [open, product])

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((previous) => ({ ...previous, [key]: value }))
    setError(null)
  }

  function handleGenerateBarcode() {
    const taken = existingBarcodes(products, product?.id)
    try {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const code = generateInternalEan13()
        if (!taken.has(code)) {
          update('barcode', code)
          return
        }
      }
      throw new Error('Gagal membuat barcode unik')
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function handleSubmit() {
    setError(null)
    const name = form.name.trim()
    if (name.length === 0) {
      setError('Nama produk wajib diisi')
      return
    }

    const barcode = form.barcode.trim()
    const barcodeProblem = barcodeError(barcode)
    if (barcodeProblem) {
      setError(barcodeProblem)
      return
    }
    if (barcode && existingBarcodes(products, product?.id).has(barcode)) {
      setError('Barcode sudah dipakai produk atau varian lain')
      return
    }

    const sellPrice = parseMoney(form.sellPrice)
    const costPrice = parseMoney(form.costPrice)
    const initialStock = Number.parseFloat(form.initialStock.replace(',', '.')) || 0
    const lowStockThreshold = Number.parseInt(form.lowStockThreshold, 10) || 0
    const priceTiers = form.priceTiers
      .filter((tier) => tier.minQty.trim() !== '' && tier.totalPrice.trim() !== '')
      .map((tier) => ({
        ...(tier.id ? { id: tier.id } : {}),
        minQty: Number.parseInt(tier.minQty, 10),
        totalPrice: parseMoney(tier.totalPrice),
        label: tier.label.trim() || null,
      }))
    for (const tier of priceTiers) {
      if (!Number.isInteger(tier.minQty) || tier.minQty < 2) {
        setError('Qty minimum harga bertingkat harus minimal 2')
        return
      }
      if (tier.totalPrice <= 0) {
        setError('Harga bertingkat harus lebih dari nol')
        return
      }
    }
    if (initialStock < 0) {
      setError('Stok awal tidak boleh negatif')
      return
    }

    try {
      if (product) {
        await updateProduct.mutateAsync({
          id: product.id,
          businessId: SESSION.businessId,
          baseVersion: product.version,
          categoryId: form.categoryId || null,
          name,
          sku: form.sku.trim() || null,
          barcode: barcode || null,
          unit: form.unit.trim() || 'pcs',
          sellPrice,
          costPrice,
          trackStock: form.trackStock,
          taxable: form.taxable,
          lowStockThreshold,
          priceTiers,
          userId: SESSION.userId,
        })
        onSaved(`Produk "${name}" diperbarui.`)
      } else {
        await createProduct.mutateAsync({
          businessId: SESSION.businessId,
          outletId: SESSION.outletId,
          categoryId: form.categoryId || null,
          name,
          sku: form.sku.trim() || null,
          barcode: barcode || null,
          unit: form.unit.trim() || 'pcs',
          sellPrice,
          costPrice,
          trackStock: form.trackStock,
          taxable: form.taxable,
          lowStockThreshold,
          priceTiers,
          initialStock,
          userId: SESSION.userId,
        })
        onSaved(`Produk "${name}" ditambahkan.`)
      }
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? 'Edit produk' : 'Tambah produk'}
      description={product ? product.name : 'Produk baru disimpan di perangkat ini.'}
      className="sm:max-w-xl"
    >
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
      >
        <label className="block">
          <span className="text-xs font-medium text-muted">Nama produk</span>
          <input
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            autoComplete="off"
            placeholder="Contoh: Baju Nevada"
            className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-muted">Kategori</span>
            <select
              value={form.categoryId}
              onChange={(event) => update('categoryId', event.target.value)}
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
            >
              <option value="">Tanpa kategori</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Satuan</span>
            <input
              value={form.unit}
              onChange={(event) => update('unit', event.target.value)}
              autoComplete="off"
              placeholder="pcs, kg, karung"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-muted">Harga jual</span>
            <input
              value={form.sellPrice}
              onChange={(event) => update('sellPrice', event.target.value)}
              inputMode="numeric"
              placeholder="0"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Harga modal</span>
            <input
              value={form.costPrice}
              onChange={(event) => update('costPrice', event.target.value)}
              inputMode="numeric"
              placeholder="0"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <div className="rounded-control border border-line bg-surface-muted px-3 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-muted">Harga bertingkat</p>
              <p className="text-[11px] leading-4 text-faint">
                Contoh: qty 3 = Rp 100.000 (harga total). Sisa qty tetap harga normal.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {form.priceTiers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm((previous) => ({ ...previous, priceTiers: [] }))}
                  className="h-8 rounded-control px-2 text-xs font-medium text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                >
                  Hapus semua
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setForm((previous) => ({
                    ...previous,
                    priceTiers: [
                      ...previous.priceTiers,
                      { key: crypto.randomUUID(), minQty: '', totalPrice: '', label: '' },
                    ],
                  }))
                }
                className="h-8 rounded-control border border-line bg-surface px-2.5 text-xs font-medium hover:bg-surface"
              >
                Tambah tier
              </button>
            </div>
          </div>
          {form.priceTiers.length > 0 && (
            <div className="mt-2.5 space-y-2">
              {form.priceTiers.map((tier, index) => (
                <div
                  key={tier.id ?? tier.key}
                  className="grid grid-cols-[64px_minmax(0,1fr)_36px] gap-2 sm:grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)_36px]"
                >
                  <input
                    value={tier.minQty}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        priceTiers: previous.priceTiers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, minQty: event.target.value } : item,
                        ),
                      }))
                    }
                    inputMode="numeric"
                    aria-label={`Qty minimum tier ${index + 1}`}
                    placeholder="Qty"
                    className="col-start-1 row-start-1 h-9 min-w-0 rounded-control border border-line bg-surface px-2 text-sm tabular focus:border-accent focus:outline-none"
                  />
                  <input
                    value={tier.totalPrice}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        priceTiers: previous.priceTiers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, totalPrice: event.target.value } : item,
                        ),
                      }))
                    }
                    inputMode="numeric"
                    aria-label={`Harga tier ${index + 1}`}
                    placeholder="Rp total"
                    className="col-start-2 row-start-1 h-9 min-w-0 rounded-control border border-line bg-surface px-2 text-sm tabular focus:border-accent focus:outline-none"
                  />
                  <input
                    value={tier.label}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        priceTiers: previous.priceTiers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, label: event.target.value } : item,
                        ),
                      }))
                    }
                    aria-label={`Label tier ${index + 1}`}
                    placeholder="Label (opsional)"
                    className="col-span-3 col-start-1 row-start-2 h-9 min-w-0 rounded-control border border-line bg-surface px-2 text-sm focus:border-accent focus:outline-none sm:col-span-1 sm:col-start-3 sm:row-start-1"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((previous) => ({
                        ...previous,
                        priceTiers: previous.priceTiers.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }))
                    }
                    aria-label={`Hapus tier ${index + 1}`}
                    title="Hapus tier"
                    className="col-start-3 row-start-1 flex size-9 items-center justify-center rounded-control border border-line bg-surface text-muted transition-colors hover:border-danger hover:bg-danger-soft hover:text-danger sm:col-start-4"
                  >
                    <X aria-hidden className="size-4" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-muted">SKU (opsional)</span>
            <input
              value={form.sku}
              onChange={(event) => update('sku', event.target.value)}
              autoComplete="off"
              placeholder="NV-01"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Barcode (opsional)</span>
            <div className="mt-1 flex gap-2">
              <input
                value={form.barcode}
                onChange={(event) => update('barcode', event.target.value)}
                autoComplete="off"
                inputMode="numeric"
                placeholder="Kosongkan atau buat otomatis"
                className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGenerateBarcode}
                title="Buat barcode EAN-13 otomatis"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-muted hover:bg-surface-muted"
              >
                <Wand2 aria-hidden className="size-4" strokeWidth={1.75} />
              </button>
            </div>
            {form.barcode.trim() && barcodeWarning(form.barcode) && (
              <span className="mt-1 block text-[11px] text-warning">
                {barcodeWarning(form.barcode)}
              </span>
            )}
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {!product && (
            <label className="block">
              <span className="text-xs font-medium text-muted">Stok awal</span>
              <input
                value={form.initialStock}
                onChange={(event) => update('initialStock', event.target.value)}
                inputMode="decimal"
                className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
              />
            </label>
          )}
          <label className="block">
            <span className="text-xs font-medium text-muted">Ambang stok rendah</span>
            <input
              value={form.lowStockThreshold}
              onChange={(event) => update('lowStockThreshold', event.target.value)}
              inputMode="numeric"
              className="mt-1 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2.5 self-end pb-2.5 text-sm">
            <input
              type="checkbox"
              checked={form.trackStock}
              onChange={(event) => update('trackStock', event.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
            Lacak stok
          </label>
          <label className="flex items-center gap-2.5 self-end pb-2.5 text-sm">
            <input
              type="checkbox"
              checked={form.taxable}
              onChange={(event) => update('taxable', event.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
            Kena pajak default
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-2 border-t border-line pt-4">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={pending}
            className="h-11 flex-[1.3] rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
          >
            {pending ? 'Menyimpan…' : product ? 'Simpan perubahan' : 'Tambah produk'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
