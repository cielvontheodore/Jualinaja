import { priceOrder } from '@jualinaja/core'
import { Minus, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cn } from '../lib/cn'
import { formatQty, formatRupiah } from '../lib/format'

interface DemoProduct {
  readonly id: string
  readonly name: string
  readonly sku: string
  readonly price: number
  readonly stock: number
  readonly category: string
  readonly unit: string
}

/**
 * Data contoh untuk kerangka F0. Katalog sungguhan akan dibaca dari SQLite
 * lewat repository di packages/db pada Fase 1–2.
 */
const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    id: 'p1',
    name: 'Beras Premium 5 kg',
    sku: 'BRS-5',
    price: 68_000,
    stock: 24,
    category: 'Sembako',
    unit: 'karung',
  },
  {
    id: 'p2',
    name: 'Minyak Goreng 2 L',
    sku: 'MYK-2',
    price: 35_500,
    stock: 18,
    category: 'Sembako',
    unit: 'pouch',
  },
  {
    id: 'p3',
    name: 'Gula Pasir 1 kg',
    sku: 'GLA-1',
    price: 17_000,
    stock: 32,
    category: 'Sembako',
    unit: 'kg',
  },
  {
    id: 'p4',
    name: 'Telur Ayam 1 kg',
    sku: 'TLR-1',
    price: 29_000,
    stock: 15,
    category: 'Sembako',
    unit: 'kg',
  },
  {
    id: 'p5',
    name: 'Indomie Goreng',
    sku: 'IDM-G',
    price: 3_200,
    stock: 120,
    category: 'Makanan',
    unit: 'pcs',
  },
  {
    id: 'p6',
    name: 'Aqua 600 ml',
    sku: 'AQA-600',
    price: 4_000,
    stock: 96,
    category: 'Minuman',
    unit: 'botol',
  },
  {
    id: 'p7',
    name: 'Teh Pucuk 350 ml',
    sku: 'TPC-350',
    price: 5_000,
    stock: 72,
    category: 'Minuman',
    unit: 'botol',
  },
  {
    id: 'p8',
    name: 'Kopi Kapal Api',
    sku: 'KPA-S',
    price: 2_500,
    stock: 150,
    category: 'Minuman',
    unit: 'sachet',
  },
  {
    id: 'p9',
    name: 'Sabun Lifebuoy 75 g',
    sku: 'LFB-75',
    price: 4_800,
    stock: 40,
    category: 'Rumah Tangga',
    unit: 'pcs',
  },
  {
    id: 'p10',
    name: 'Sampo Sunsilk 170 ml',
    sku: 'SNK-170',
    price: 22_000,
    stock: 12,
    category: 'Rumah Tangga',
    unit: 'botol',
  },
  {
    id: 'p11',
    name: 'Rinso Cair 800 ml',
    sku: 'RNS-800',
    price: 21_500,
    stock: 9,
    category: 'Rumah Tangga',
    unit: 'pouch',
  },
  {
    id: 'p12',
    name: 'Roti Tawar Sari Roti',
    sku: 'SRT-1',
    price: 16_500,
    stock: 0,
    category: 'Makanan',
    unit: 'bungkus',
  },
  {
    id: 'p13',
    name: 'Susu UHT Ultra 250 ml',
    sku: 'ULT-250',
    price: 6_500,
    stock: 48,
    category: 'Minuman',
    unit: 'kotak',
  },
  {
    id: 'p14',
    name: 'Tisu Paseo 250 lembar',
    sku: 'PSO-250',
    price: 18_500,
    stock: 20,
    category: 'Rumah Tangga',
    unit: 'pak',
  },
  {
    id: 'p15',
    name: 'Baterai ABC AA isi 2',
    sku: 'ABC-AA2',
    price: 9_000,
    stock: 30,
    category: 'Rumah Tangga',
    unit: 'pak',
  },
  {
    id: 'p16',
    name: 'Kecap Bango 135 ml',
    sku: 'BGO-135',
    price: 8_500,
    stock: 26,
    category: 'Sembako',
    unit: 'botol',
  },
]

const CATEGORIES = ['Semua', 'Sembako', 'Makanan', 'Minuman', 'Rumah Tangga'] as const

export function PosPage() {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('Semua')
  const [notice, setNotice] = useState<string | null>(null)

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return DEMO_PRODUCTS.filter((product) => {
      const matchesCategory = category === 'Semua' || product.category === category
      const matchesQuery =
        needle.length === 0 ||
        product.name.toLowerCase().includes(needle) ||
        product.sku.toLowerCase().includes(needle)
      return matchesCategory && matchesQuery
    })
  }, [query, category])

  const pricing = useMemo(() => {
    const lines = Object.entries(cart).flatMap(([id, qty]) => {
      const product = DEMO_PRODUCTS.find((item) => item.id === id)
      if (!product) return []
      return [{ id: product.id, unitPrice: product.price, qty }]
    })
    return priceOrder({ lines })
  }, [cart])

  const itemCount = useMemo(() => Object.values(cart).reduce((sum, qty) => sum + qty, 0), [cart])

  function addToCart(id: string) {
    setNotice(null)
    setCart((previous) => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }))
  }

  function changeQty(id: string, delta: number) {
    setNotice(null)
    setCart((previous) => {
      const next = (previous[id] ?? 0) + delta
      if (next <= 0) {
        const rest = { ...previous }
        delete rest[id]
        return rest
      }
      return { ...previous, [id]: next }
    })
  }

  function clearCart() {
    setCart({})
    setNotice(null)
  }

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

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
          {CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              aria-pressed={category === item}
              className={cn(
                'shrink-0 rounded-full border px-4 py-2 text-sm transition-colors',
                category === item
                  ? 'border-accent bg-accent text-surface'
                  : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink',
              )}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product) => {
            const inCart = cart[product.id] ?? 0
            const soldOut = product.stock === 0
            return (
              <button
                key={product.id}
                type="button"
                disabled={soldOut}
                onClick={() => addToCart(product.id)}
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
              onClick={clearCart}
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
              {Object.entries(cart).map(([id, qty]) => {
                const product = DEMO_PRODUCTS.find((item) => item.id === id)
                if (!product) return null
                return (
                  <li key={id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{product.name}</p>
                        <p className="text-xs text-muted tabular">
                          {formatRupiah(product.price)} · {product.unit}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-medium tabular">
                        {formatRupiah(product.price * qty)}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-control border border-line">
                        <button
                          type="button"
                          aria-label={`Kurangi ${product.name}`}
                          onClick={() => changeQty(id, -1)}
                          className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          <Minus aria-hidden className="size-4" strokeWidth={1.75} />
                        </button>
                        <span className="w-9 text-center text-sm tabular">{formatQty(qty)}</span>
                        <button
                          type="button"
                          aria-label={`Tambah ${product.name}`}
                          onClick={() => changeQty(id, 1)}
                          className="flex size-8 items-center justify-center text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          <Plus aria-hidden className="size-4" strokeWidth={1.75} />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => changeQty(id, -qty)}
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
                'Pembayaran dan cetak struk tersambung pada Fase 3. Keranjang ini belum tercatat.',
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
