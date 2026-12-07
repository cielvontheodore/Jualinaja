import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { AppShell } from './components/app-shell'
import { HistoryPage } from './routes/history'
import { PlaceholderPage } from './routes/placeholder'
import { PosPage } from './routes/pos'
import { SyncPage } from './routes/sync'

function RootLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  )
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <PlaceholderPage
      title="Halaman tidak ditemukan"
      description="Alamat yang kamu buka belum tersedia di versi ini."
    />
  ),
})

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: PosPage,
})

const historyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/riwayat',
  component: HistoryPage,
})

const syncRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sinkronisasi',
  component: SyncPage,
})

const productsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/produk',
  component: () => (
    <PlaceholderPage
      title="Produk"
      description="Kelola katalog, varian, harga, dan barcode. Masuk di Fase 1–2."
    />
  ),
})

const stockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stok',
  component: () => (
    <PlaceholderPage
      title="Stok"
      description="Pergerakan stok, penyesuaian, dan opname. Masuk di Fase 5."
    />
  ),
})

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/laporan',
  component: () => (
    <PlaceholderPage
      title="Laporan"
      description="Penjualan harian, produk terlaris, dan rekap shift. Masuk di Fase 6."
    />
  ),
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pengaturan',
  component: () => (
    <PlaceholderPage
      title="Pengaturan"
      description="Outlet, pajak, printer, pengguna, dan perangkat. Masuk setelah Fase 4."
    />
  ),
})

const routeTree = rootRoute.addChildren([
  posRoute,
  historyRoute,
  syncRoute,
  productsRoute,
  stockRoute,
  reportsRoute,
  settingsRoute,
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
