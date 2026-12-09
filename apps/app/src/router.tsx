import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { AdminOnly } from './components/admin-only'
import { AppShell } from './components/app-shell'
import { HistoryPage } from './routes/history'
import { PlaceholderPage } from './routes/placeholder'
import { PosPage } from './routes/pos'
import { ProductsPage } from './routes/products'
import { ReportsPage } from './routes/reports'
import { SettingsPage } from './routes/settings'
import { StockPage } from './routes/stock'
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
  component: () => (
    <AdminOnly>
      <SyncPage />
    </AdminOnly>
  ),
})

const productsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/produk',
  component: () => (
    <AdminOnly>
      <ProductsPage />
    </AdminOnly>
  ),
})

const stockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stok',
  component: () => (
    <AdminOnly>
      <StockPage />
    </AdminOnly>
  ),
})

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/laporan',
  component: () => (
    <AdminOnly>
      <ReportsPage />
    </AdminOnly>
  ),
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pengaturan',
  component: () => (
    <AdminOnly>
      <SettingsPage />
    </AdminOnly>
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
