import type { ReactNode } from 'react'
import { SESSION } from '../lib/session'

export function AdminOnly({ children }: { readonly children: ReactNode }) {
  if (SESSION.role === 'owner' || SESSION.role === 'admin') return <>{children}</>
  return (
    <div className="px-4 py-10 md:px-6">
      <div className="mx-auto max-w-md rounded-card border border-line bg-surface px-5 py-8 text-center">
        <p className="text-sm font-semibold">Akses ditolak</p>
        <p className="mt-1 text-sm text-muted">
          Halaman ini hanya untuk owner atau admin. Masuk dengan akun yang punya akses.
        </p>
      </div>
    </div>
  )
}
