import { Link } from '@tanstack/react-router'
import { BarChart3, Boxes, Package, Receipt, Settings, Store, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'

const navItems = [
  { to: '/', label: 'Kasir', icon: Receipt },
  { to: '/produk', label: 'Produk', icon: Package },
  { to: '/stok', label: 'Stok', icon: Boxes },
  { to: '/laporan', label: 'Laporan', icon: BarChart3 },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-16 items-center gap-2 px-4">
          <span className="flex size-8 items-center justify-center rounded-control bg-accent text-surface">
            <Store aria-hidden className="size-[18px]" strokeWidth={1.75} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Jualinaja</span>
        </div>

        <nav aria-label="Navigasi utama" className="flex flex-1 flex-col gap-1 px-3 py-2">
          {navItems.map((item) => (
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

        <div className="border-t border-line px-4 py-4">
          <p className="text-sm font-medium">Rina</p>
          <p className="text-xs text-muted">Kasir</p>
        </div>
      </aside>

      <div className="md:pl-60">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-4 border-b border-line bg-paper/90 px-4 backdrop-blur md:h-16 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-control bg-accent text-surface md:hidden">
              <Store aria-hidden className="size-[18px]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight">Toko Contoh</p>
              <p className="truncate text-xs text-muted">Shift belum dibuka</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted sm:inline-flex">
              <WifiOff aria-hidden className="size-3.5" strokeWidth={1.75} />
              Mode lokal
            </span>
            <span className="inline-flex size-8 items-center justify-center rounded-full border border-line bg-surface text-xs font-medium text-muted">
              R
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] pb-20 md:pb-6">{children}</main>
      </div>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface md:hidden"
      >
        {navItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex flex-col items-center gap-1 py-2.5 text-[11px]"
            inactiveProps={{ className: 'text-muted' }}
            activeProps={{ className: 'text-accent-strong' }}
          >
            <item.icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
