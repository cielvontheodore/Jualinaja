import { Link } from '@tanstack/react-router'
import {
  BarChart3,
  Boxes,
  CloudOff,
  History,
  Package,
  Receipt,
  Settings,
  Store,
  WifiOff,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useOutboxCount } from '../lib/queries'
import { SESSION } from '../lib/session'
import { CashierSwitchDialog } from './cashier-switch'
import { ShiftStatus } from './shift-context'

const navItems = [
  { to: '/', label: 'Kasir', icon: Receipt },
  { to: '/riwayat', label: 'Riwayat', icon: History },
  { to: '/sinkronisasi', label: 'Sinkron', icon: CloudOff },
  { to: '/produk', label: 'Produk', icon: Package },
  { to: '/stok', label: 'Stok', icon: Boxes },
  { to: '/laporan', label: 'Laporan', icon: BarChart3 },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const

const ADMIN_ROUTES = new Set(['/sinkronisasi', '/produk', '/stok', '/laporan', '/pengaturan'])

export function AppShell({ children }: { children: ReactNode }) {
  const outbox = useOutboxCount()
  const [switchOpen, setSwitchOpen] = useState(false)
  const canAdmin = SESSION.role === 'owner' || SESSION.role === 'admin'
  const visibleNav = canAdmin ? navItems : navItems.filter((item) => !ADMIN_ROUTES.has(item.to))

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-control bg-accent px-3 py-2 text-sm font-medium text-surface focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Lewati ke konten
      </a>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-surface pl-[env(safe-area-inset-left)] md:flex">
        <div className="flex h-16 items-center gap-2 px-4">
          <span className="flex size-8 items-center justify-center rounded-control bg-accent text-surface">
            <Store aria-hidden className="size-[18px]" strokeWidth={1.75} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Jualinaja</span>
        </div>

        <nav aria-label="Navigasi utama" className="flex flex-1 flex-col gap-1 px-3 py-2">
          {visibleNav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex h-9 items-center gap-3 rounded-control px-3 text-sm transition-colors"
              inactiveProps={{ className: 'text-muted hover:bg-surface-muted hover:text-ink' }}
              activeProps={{
                className: 'bg-accent-soft font-medium text-accent-strong hover:bg-accent-soft',
              }}
            >
              <item.icon aria-hidden className="size-4" strokeWidth={1.75} />
              {item.label}
            </Link>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => setSwitchOpen(true)}
          className="border-t border-line px-4 py-4 text-left transition-colors hover:bg-surface-muted"
        >
          <p className="text-sm font-medium">{SESSION.cashierName}</p>
          <p className="text-xs text-muted">Kasir · ganti</p>
        </button>
      </aside>

      <div className="md:pl-60">
        <header className="sticky top-0 z-10 flex min-h-14 items-center justify-between gap-4 border-b border-line bg-paper/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:min-h-16 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-control bg-accent text-surface md:hidden">
              <Store aria-hidden className="size-[18px]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight">{SESSION.outletName}</p>
              <div className="mt-0.5 flex items-center gap-2">
                <ShiftStatus />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted sm:inline-flex">
              <WifiOff aria-hidden className="size-3.5" strokeWidth={1.75} />
              Mode lokal
              {outbox.data !== undefined && outbox.data > 0 && (
                <span className="rounded-full bg-warning-soft px-1.5 text-[10px] font-medium text-warning tabular">
                  {outbox.data} antre
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setSwitchOpen(true)}
              aria-label="Ganti kasir"
              className="inline-flex size-8 items-center justify-center rounded-full border border-line bg-surface text-xs font-medium text-muted hover:bg-surface-muted"
            >
              {SESSION.cashierName.slice(0, 1)}
            </button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1400px] pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-6"
        >
          {children}
        </main>
      </div>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-20 grid border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        style={{ gridTemplateColumns: `repeat(${visibleNav.length}, minmax(0, 1fr))` }}
      >
        {visibleNav.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex flex-col items-center gap-1 py-2.5 text-[10px]"
            inactiveProps={{ className: 'text-muted' }}
            activeProps={{ className: 'text-accent-strong' }}
          >
            <item.icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
            {item.label}
          </Link>
        ))}
      </nav>

      <CashierSwitchDialog open={switchOpen} onClose={() => setSwitchOpen(false)} />
    </div>
  )
}
