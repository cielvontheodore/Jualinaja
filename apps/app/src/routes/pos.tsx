import {
  addLine,
  type CartState,
  cartItemCount,
  emptyCart,
  priceCart,
  setOrderDiscount,
  updateLine,
  uuidv7,
} from '@jualinaja/core'
import type { CatalogCategory, CatalogProduct, CatalogVariant } from '@jualinaja/db'
import { Inbox, ScanBarcode, Search, ShoppingBag } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CameraScanner } from '../components/camera-scanner'
import { CartPanel } from '../components/cart-panel'
import { DiscountDialog } from '../components/discount-dialog'
import { Modal } from '../components/modal'
import { NoteDialog } from '../components/note-dialog'
import { PaymentDialog } from '../components/payment-dialog'
import { ReceiptDialog } from '../components/receipt-dialog'
import { useShift } from '../components/shift-context'
import { cn } from '../lib/cn'
import { formatQty, formatRupiah, formatTime } from '../lib/format'
import { type HeldCart, heldCartLabel, loadHeldCarts, saveHeldCarts } from '../lib/held-carts'
import { useCatalogData } from '../lib/queries'
import { SESSION } from '../lib/session'

const ALL_CATEGORIES = 'all'

export function PosPage() {
  const [cart, setCart] = useState<CartState>(emptyCart)
  const [query, setQuery] = useState('')
  const [scanNotice, setScanNotice] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [categoryId, setCategoryId] = useState<string>(ALL_CATEGORIES)
  const [variantProduct, setVariantProduct] = useState<CatalogProduct | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>(loadHeldCarts)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null)
  const [discountTarget, setDiscountTarget] = useState<
    { readonly scope: 'line'; readonly key: string } | { readonly scope: 'order' } | null
  >(null)
  const [noteKey, setNoteKey] = useState<string | null>(null)
  const { shift, openShiftDialog } = useShift()

  useEffect(() => {
    saveHeldCarts(heldCarts)
  }, [heldCarts])

  const catalog = useCatalogData()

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

  const pricing = useMemo(() => priceCart({ ...cart, roundingTo: SESSION.roundingTo }), [cart])
  const itemCount = cartItemCount(cart)

  function addProduct(product: CatalogProduct, variant?: CatalogVariant) {
    setCart((previous) =>
      addLine(previous, {
        key: variant ? `${product.id}:${variant.id}` : product.id,
        productId: product.id,
        variantId: variant?.id,
        name: variant ? `${product.name} — ${variant.name}` : product.name,
        sku: variant?.sku ?? product.sku ?? undefined,
        unit: product.unit,
        unitPrice: variant?.price ?? product.price,
        unitCost: variant?.costPrice ?? product.costPrice,
        qty: 1,
        ...(product.taxBps > 0
          ? { tax: { bps: product.taxBps, inclusive: product.taxInclusive } }
          : {}),
        ...(product.priceTiers.length > 0
          ? {
              priceTiers: product.priceTiers.map((tier) => ({
                minQty: tier.minQty,
                totalPrice: tier.totalPrice,
              })),
            }
          : {}),
      }),
    )
  }

  function handleProductClick(product: CatalogProduct) {
    if (product.variants.length > 0) {
      setVariantProduct(product)
      return
    }
    addProduct(product)
  }

  function scanLookup(raw: string): { product: CatalogProduct; variant?: CatalogVariant } | null {
    const needle = raw.trim().toLowerCase()
    if (needle.length === 0) return null

    for (const product of products) {
      const variant = product.variants.find((item) => item.barcode?.toLowerCase() === needle)
      if (variant) return { product, variant }
    }

    for (const product of products) {
      if (product.barcode?.toLowerCase() === needle) return { product }
    }

    for (const product of products) {
      if (product.sku?.toLowerCase() === needle) return { product }
    }

    const byName = products.find((product) => product.name.toLowerCase() === needle)
    if (byName) return { product: byName }
    const [onlyProduct] = visibleProducts
    if (visibleProducts.length === 1 && onlyProduct) return { product: onlyProduct }
    return null
  }

  function applyScan(raw: string): boolean {
    const match = scanLookup(raw)
    if (!match) return false
    if (match.variant) {
      addProduct(match.product, match.variant)
    } else if (match.product.variants.length > 0) {
      setVariantProduct(match.product)
    } else {
      addProduct(match.product)
    }
    setQuery('')
    return true
  }

  function handleScanSubmit() {
    if (applyScan(query)) {
      setScanNotice(null)
      return
    }
    if (query.trim().length > 0) {
      setScanNotice(`"${query.trim()}" tidak cocok dengan produk mana pun.`)
    }
  }

  function handleCameraDetected(barcode: string) {
    setScannerOpen(false)
    if (applyScan(barcode)) {
      setScanNotice(null)
      return
    }
    setScanNotice(`Barcode ${barcode} tidak ditemukan.`)
  }

  function chooseVariant(product: CatalogProduct, variant: CatalogVariant) {
    addProduct(product, variant)
    setVariantProduct(null)
  }

  function cartQty(productId: string): number {
    return cart.lines
      .filter((line) => line.productId === productId)
      .reduce((sum, line) => sum + line.qty, 0)
  }

  function handlePay() {
    setCartOpen(false)
    if (!shift) {
      openShiftDialog()
      return
    }
    setPaymentOpen(true)
  }

  function holdCurrentCart() {
    if (cart.lines.length === 0) return
    const snapshot: HeldCart = {
      id: uuidv7(),
      label: heldCartLabel(cart),
      createdAt: Date.now(),
      cart,
    }
    setHeldCarts((previous) => [snapshot, ...previous])
    setCart(emptyCart)
    setCartOpen(false)
  }

  function recallHeld(held: HeldCart) {
    const remaining = heldCarts.filter((item) => item.id !== held.id)
    const next =
      cart.lines.length > 0
        ? [
            {
              id: uuidv7(),
              label: heldCartLabel(cart),
              createdAt: Date.now(),
              cart,
            } satisfies HeldCart,
            ...remaining,
          ]
        : remaining
    setHeldCarts(next)
    setCart(held.cart)
    setHeldOpen(false)
  }

  function removeHeld(id: string) {
    setHeldCarts((previous) => previous.filter((item) => item.id !== id))
  }

  const discountLine =
    discountTarget?.scope === 'line'
      ? cart.lines.find((line) => line.key === discountTarget.key)
      : undefined
  const noteLine = noteKey ? cart.lines.find((line) => line.key === noteKey) : undefined

  function applyDiscount(discount: Parameters<typeof setOrderDiscount>[1]) {
    if (!discountTarget) return
    if (discountTarget.scope === 'order') {
      setCart((previous) => setOrderDiscount(previous, discount))
      return
    }
    const key = discountTarget.key
    setCart((previous) =>
      previous.lines.some((line) => line.key === key)
        ? updateLine(previous, key, { discount })
        : previous,
    )
  }

  function saveNote(note: string | undefined) {
    if (!noteKey) return
    const key = noteKey
    setCart((previous) =>
      previous.lines.some((line) => line.key === key)
        ? updateLine(previous, key, { note })
        : previous,
    )
  }

  const categoryOptions: readonly CatalogCategory[] = categories

  return (
    <div className="grid min-h-[calc(100dvh-3.5rem)] pb-24 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
      <section className="min-w-0 px-4 py-4 md:px-6 md:py-6" aria-label="Katalog produk">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-1 gap-2">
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
                onChange={(event) => {
                  setQuery(event.target.value)
                  setScanNotice(null)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  handleScanSubmit()
                }}
                placeholder="Cari produk atau scan barcode"
                enterKeyHint="done"
                className="h-11 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan pakai kamera"
              title="Scan pakai kamera"
              className="inline-flex size-11 shrink-0 items-center justify-center self-end rounded-control border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:bg-surface-muted sm:self-auto"
            >
              <ScanBarcode aria-hidden className="size-5" strokeWidth={1.75} />
            </button>
          </div>
          {heldCarts.length > 0 && (
            <button
              type="button"
              onClick={() => setHeldOpen(true)}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 self-start rounded-control border border-warning/30 bg-warning-soft px-3 text-sm font-medium text-warning transition-colors hover:bg-warning-soft/70 sm:self-auto"
            >
              <Inbox aria-hidden className="size-4" strokeWidth={1.75} />
              {heldCarts.length} ditahan
            </button>
          )}
        </div>

        {scanNotice && (
          <p
            role="status"
            className="mt-2 rounded-control bg-warning-soft px-3 py-2 text-xs text-warning"
          >
            {scanNotice}
          </p>
        )}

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
                const lowStock =
                  !soldOut &&
                  product.lowStockThreshold > 0 &&
                  product.stock <= product.lowStockThreshold
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={soldOut}
                    onClick={() => handleProductClick(product)}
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
                      <span
                        className={lowStock ? 'text-[11px] text-warning' : 'text-[11px] text-muted'}
                      >
                        {soldOut
                          ? 'Habis'
                          : product.variants.length > 0
                            ? `${product.variants.length} varian`
                            : `Stok ${formatQty(product.stock)}`}
                      </span>
                    </span>
                    {lowStock && (
                      <span className="mt-1 inline-flex w-fit rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-medium text-warning">
                        Stok rendah
                      </span>
                    )}
                    {product.priceTiers.length > 0 && (
                      <span className="mt-1 inline-flex w-fit rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-strong">
                        {product.priceTiers
                          .map((tier) => `${tier.minQty} = ${formatRupiah(tier.totalPrice)}`)
                          .join(' · ')}
                      </span>
                    )}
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
        className="hidden border-l border-line bg-surface lg:sticky lg:top-16 lg:flex lg:h-[calc(100dvh-4rem)] lg:flex-col"
      >
        <CartPanel
          cart={cart}
          pricing={pricing}
          hasShift={shift !== null}
          onChange={setCart}
          onPay={handlePay}
          onHold={holdCurrentCart}
          onEditLineDiscount={(key) => setDiscountTarget({ scope: 'line', key })}
          onEditLineNote={setNoteKey}
          onEditOrderDiscount={() => setDiscountTarget({ scope: 'order' })}
        />
      </aside>

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line bg-surface px-3 py-2 lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex h-11 w-full items-center justify-between rounded-control bg-accent px-3 text-surface"
          >
            <span className="inline-flex items-center gap-2 text-sm font-medium">
              <ShoppingBag aria-hidden className="size-4" strokeWidth={1.75} />
              {formatQty(itemCount)} item
            </span>
            <span className="text-sm font-semibold tabular">{formatRupiah(pricing.total)}</span>
          </button>
        </div>
      )}

      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title="Keranjang"
        wide
        className="max-h-[88dvh]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <CartPanel
            cart={cart}
            pricing={pricing}
            hasShift={shift !== null}
            onChange={setCart}
            onPay={handlePay}
            onHold={holdCurrentCart}
            onEditLineDiscount={(key) => setDiscountTarget({ scope: 'line', key })}
            onEditLineNote={setNoteKey}
            onEditOrderDiscount={() => setDiscountTarget({ scope: 'order' })}
            onAfterPay={() => setCartOpen(false)}
          />
        </div>
      </Modal>

      <Modal
        open={heldOpen}
        onClose={() => setHeldOpen(false)}
        title="Pesanan ditahan"
        description={`${heldCarts.length} pesanan tersimpan di perangkat ini.`}
        wide
      >
        <div className="overflow-y-auto px-4 py-3">
          <ul className="space-y-2">
            {heldCarts.map((held) => {
              const total = priceCart({
                ...held.cart,
                roundingTo: SESSION.roundingTo,
              }).total
              return (
                <li key={held.id} className="rounded-card border border-line bg-surface px-3 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{held.label}</p>
                      <p className="mt-0.5 text-xs text-muted tabular">
                        {formatTime(held.createdAt)} · {formatQty(cartItemCount(held.cart))} item
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular">{formatRupiah(total)}</p>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => recallHeld(held)}
                      className="h-9 flex-1 rounded-control bg-accent text-xs font-semibold text-surface transition-colors hover:bg-accent-strong"
                    >
                      Lanjutkan
                    </button>
                    <button
                      type="button"
                      onClick={() => removeHeld(held.id)}
                      className="h-9 rounded-control border border-line bg-surface px-3 text-xs font-medium text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                    >
                      Hapus
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {heldCarts.length === 0 && (
            <p className="py-10 text-center text-sm text-muted">Tidak ada pesanan ditahan.</p>
          )}
        </div>
      </Modal>

      <Modal
        open={variantProduct !== null}
        onClose={() => setVariantProduct(null)}
        title={variantProduct?.name ?? 'Pilih varian'}
        description="Harga dan stok mengikuti varian."
      >
        <div className="overflow-y-auto px-4 py-3">
          <ul className="space-y-2">
            {variantProduct?.variants.map((variant) => {
              const soldOut = variant.stock <= 0
              return (
                <li key={variant.id}>
                  <button
                    type="button"
                    disabled={soldOut}
                    onClick={() => chooseVariant(variantProduct, variant)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-control border border-line px-3 py-3 text-left transition-colors',
                      soldOut
                        ? 'cursor-not-allowed opacity-55'
                        : 'hover:border-accent hover:bg-accent-soft/40',
                    )}
                  >
                    <span>
                      <span className="block text-sm font-medium">{variant.name}</span>
                      <span className="block text-xs text-muted">
                        {soldOut ? 'Habis' : `Stok ${formatQty(variant.stock)}`}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular">
                      {formatRupiah(variant.price)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </Modal>

      <CameraScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleCameraDetected}
      />
      <PaymentDialog
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        cart={cart}
        pricing={pricing}
        onCompleted={(orderId) => {
          setPaymentOpen(false)
          setCart(emptyCart)
          setReceiptOrderId(orderId)
        }}
      />

      <ReceiptDialog orderId={receiptOrderId} onClose={() => setReceiptOrderId(null)} />

      <DiscountDialog
        open={discountTarget !== null}
        onClose={() => setDiscountTarget(null)}
        title={
          discountTarget?.scope === 'line' && discountLine
            ? `Diskon ${discountLine.name}`
            : 'Diskon pesanan'
        }
        description={
          discountTarget?.scope === 'line'
            ? 'Diskon untuk baris ini saja.'
            : 'Diskon untuk seluruh pesanan.'
        }
        base={
          discountTarget?.scope === 'line' && discountLine
            ? discountLine.unitPrice * discountLine.qty
            : pricing.netSubtotal
        }
        current={
          discountTarget?.scope === 'line'
            ? discountLine?.discount
            : discountTarget?.scope === 'order'
              ? cart.orderDiscount
              : undefined
        }
        onApply={applyDiscount}
      />

      <NoteDialog
        open={noteKey !== null}
        onClose={() => setNoteKey(null)}
        title={noteLine ? `Catatan ${noteLine.name}` : 'Catatan item'}
        initial={noteLine?.note}
        onSave={saveNote}
      />
    </div>
  )
}
