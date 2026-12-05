import {
  addLine,
  type CartState,
  cartItemCount,
  clearCart,
  emptyCart,
  priceCart,
  removeLine,
  setLineQty,
} from '@jualinaja/core'
import {
  type CatalogCategory,
  type CatalogProduct,
  DEMO_BUSINESS_ID,
  DEMO_OUTLET_ID,
  listCategories,
  listProducts,
} from '@jualinaja/db'
import { useQuery } from '@tanstack/react-query'
import { Minus, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { getDatabase } from '../db'
import { cn } from '../lib/cn'
import { formatQty, formatRupiah } from '../lib/format'

const ALL_CATEGORIES = 'all'

export function PosPage() {
  const [cart, setCart] = useState<CartState>(emptyCart)
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState<string>(ALL_CATEGORIES)
  const [notice, setNotice] = useState<string | null>(null)

  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: async () => {
      const database = await getDatabase()
      const [products, categories] = await Promise.all([
        listProducts(database.orm, {
          businessId: DEMO_BUSINESS_ID,
          outletId: DEMO_OUTLET_ID,
        }),
        listCategories(database.orm, DEMO_BUSINESS_ID),
      ])
      return { products, categories }
    },
  })

  const products = catalog.data?.products ?? []
  const categories = catalog.data?.categories ?? []

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      const matchesCategory = categoryId === ALL_CATEGORIES || product.categoryId === categoryId
      const matchesQuery =
        needle.length === 0 ||
        product.name.toLowerCase().includes(needle) ||
        (product.sku?.toLowerCase().includes(needle) ?? false) ||
        (product.barcode?.includes(needle) ?? false)
      return matchesCategory && matchesQuery
    })
  }, [products, query, categoryId])

  const pricing = useMemo(() => priceCart(cart), [cart])
  const itemCount = cartItemCount(cart)

  function addToCart(product: CatalogProduct) {
    setNotice(null)
    setCart((previous) =>
      addLine(previous, {
        key: product.id,
        productId: product.id,
        name: product.name,
        sku: product.sku ?? undefined,
        unit: product.unit,
        unitPrice: product.price,
        qty: 1,
      }),
    )
  }

  function changeQty(key: string, delta: number) {
    setNotice(null)
    setCart((previous) => {
      const line = previous.lines.find((item) => item.key === key)
      if (!line) return previous
      return setLineQty(previous, key, line.qty + delta)
    })
  }

  function removeCartLine(key: string) {
    setNotice(null)
    setCart((previous) => removeLine(previous, key))
  }

  function clearCurrentCart() {
    setCart(clearCart(cart))
    setNotice(null)
  }

  function cartQty(productId: string): number {
    return cart.lines.find((line) => line.key === productId)?.qty ?? 0
  }

  const categoryOptions: CatalogCategory[] = categories

  return (
    <div className="grid min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="min-w-0 px-4 py-4 md:px-6 md:py-6" aria-label="Katalog produk">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Cari produk atau scan barcode</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari produk atau scan barcode"
              className="h-11 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-faint focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <p className="mt-2 text-xs text-faint">
          {catalog.data
            ? `${products.length} produk dari database lokal`
            : catalog.isError
              ? 'Database lokal gagal dimuat'
              : 'Memuat katalog dari database lokal…'}
        </p>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setCategoryId(ALL_CATEGORIES)}
            aria-pressed={categoryId === ALL_CATEGORIES}
            className={cn(
              'shrink-0 rounded-full border px-4 py-2 text-sm transition-colors',
              categoryId === ALL_CATEGORIES
                ? 'border-accent bg-accent text-surface'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
            )}
          >
            Semua
          </button>
          {categoryOptions.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryId(category.id)}
              aria-pressed={categoryId === category.id}
              className={cn(
                'shrink-0 rounded-full border px-4 py-2 text-sm transition-colors',
                categoryId === category.id
                  ? 'border-accent bg-accent text-surface'
                  : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
              )}
            >
              {category.name}
            </button>
          ))}
        </div>

        {catalog.isError ? (
          <div className="mt-10 rounded-card border border-danger/30 bg-danger-soft px-4 py-8 text-center">
            <p className="text-sm font-medium text-danger">Katalog belum bisa dimuat</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted">
              {catalog.error instanceof Error
                ? catalog.error.message
                : 'Terjadi kesalahan tak dikenal'}
            </p>
            <button
              type="button"
              onClick={() => void catalog.refetch()}
              className="mt-4 rounded-control border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-surface-muted"
            >
              Coba lagi
            </button>
          </div>
        ) : catalog.isPending ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-hidden>
            {['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'].map((skeleton) => (
              <div
                key={skeleton}
                className="flex min-h-[104px] flex-col justify-between rounded-card border border-line bg-surface p-3"
              >
                <span className="h-3.5 w-3/4 rounded-sm bg-surface-muted" />
                <span className="h-3.5 w-1/2 rounded-sm bg-surface-muted" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visibleProducts.map((product) => {
                const inCart = cartQty(product.id)
                const soldOut = product.stock <= 0
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={soldOut}
                    onClick={() => addToCart(product)}
                    className={cn(
                      'group flex min-h-[104px] flex-col justify-between rounded-card border border-line bg-surface p-3 text-left transition-colors',
                      soldOut
                        ? 'cursor-not-allowed opacity-55'
                        : 'hover:border-accent hover:bg-accent-soft/40',
                    )}
                  >
                    <span className="text-sm font-medium leading-snug">{product.name}</span>
                    <span className="mt-3 flex items-end justify-between gap-2">
                      <span className="text-sm font-semibold tabular">
                        {formatRupiah(product.price)}
                      </span>
                      <span className="text-[11px] text-muted">
                        {soldOut ? 'Habis' : `Stok ${formatQty(product.stock)}`}
                      </span>
                    </span>
                    {inCart > 0 && (
                      <span className="mt-1 text-[11px] font-medium text-accent-strong tabular">
                        {inCart} di pesanan
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {visibleProducts.length === 0 && (
              <div className="mt-10 rounded-card border border-dashed border-line-strong px-4 py-10 text-center">
                <p className="text-sm font-medium">Produk tidak ditemukan</p>
                <p className="mt-1 text-sm text-muted">Coba kata kunci lain atau ganti kategori.</p>
              </div>
            )}
          </>
        )}
      </section>

      <aside
        aria-label="Pesanan"
        className="flex flex-col border-t border-line bg-surface lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:border-l lg:border-t-0"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Pesanan</h2>
            <p className="text-xs text-muted tabular">
              {itemCount === 0 ? 'Belum ada item' : `${formatQty(itemCount)} item`}
            </p>
          </div>
          {itemCount > 0 && (
            <button
              type="button"
              onClick={clearCurrentCart}
              className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
              Kosongkan
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4">
          {itemCount === 0 ? (
            <div className="flex h-full min-h-40 flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-muted">Keranjang kosong</p>
              <p className="mt-1 max-w-48 text-xs leading-5 text-faint">
                Pilih produk di sebelah kiri untuk mulai transaksi.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {cart.lines.map((line) => {
                const priced = pricing.lines.find((item) => item.id === line.key)
                return (
                  <li key={line.key} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{line.name}</p>
                        <p className="text-xs text-muted tabular">
                          {formatRupiah(line.unitPrice)} · {line.unit}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-medium tabular">
                        {formatRupiah(priced?.lineTotal ?? line.unitPrice * line.qty)}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-control border border-line">
                        <button
                          type="button"
                          aria-label={`Kurangi ${line.name}`}
                          onClick={() => changeQty(line.key, -1)}
                          className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          <Minus aria-hidden className="size-4" strokeWidth={1.75} />
                        </button>
                        <span className="w-9 text-center text-sm tabular">
                          {formatQty(line.qty)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tambah ${line.name}`}
                          onClick={() => changeQty(line.key, 1)}
                          className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          <Plus aria-hidden className="size-4" strokeWidth={1.75} />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCartLine(line.key)}
                        className="rounded-control px-2 py-1 text-xs text-faint transition-colors hover:text-danger"
                      >
                        Hapus
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-line px-4 py-4">
          <dl className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="tabular">{formatRupiah(pricing.netSubtotal)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Pajak</dt>
              <dd className="text-muted">0%</dd>
            </div>
            <div className="flex items-center justify-between border-t border-dashed border-line-strong pt-3">
              <dt className="font-medium">Total</dt>
              <dd className="text-lg font-semibold tabular">{formatRupiah(pricing.total)}</dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={itemCount === 0}
            onClick={() =>
              setNotice(
                'Pembayaran tunai dan cetak struk tersambung di Fase 2. Keranjang ini belum tercatat.',
              )
            }
            className={cn(
              'mt-3 flex h-12 w-full items-center justify-center rounded-control text-sm font-semibold transition-colors',
              itemCount === 0
                ? 'cursor-not-allowed bg-surface-muted text-faint'
                : 'bg-accent text-surface hover:bg-accent-strong',
            )}
          >
            Bayar
            {itemCount > 0 && <span className="ml-2 tabular">{formatRupiah(pricing.total)}</span>}
          </button>

          {notice && (
            <p
              role="status"
              className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-xs leading-5 text-warning"
            >
              {notice}
            </p>
          )}
        </div>
      </aside>
    </div>
  )
}
