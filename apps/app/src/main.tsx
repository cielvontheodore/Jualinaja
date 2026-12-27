import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ShiftProvider } from './components/shift-context'
import { SyncProvider } from './components/sync-provider'
import { router } from './router'

function isNativeShell(): boolean {
  const capacitor = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return (
    (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) ||
    capacitor?.isNativePlatform?.() === true
  )
}

if (import.meta.env.PROD && !isNativeShell() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('Service worker gagal didaftarkan', error)
    })
  })
}

const queryClient = new QueryClient({
  defaultOptions: {
    // Aplikasi offline-first: query/mutation lokal SQLite tidak boleh ditahan
    // React Query saat navigator.onLine false. Sync diurus SyncProvider.
    queries: {
      staleTime: 30_000,
      retry: 1,
      networkMode: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
})

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ShiftProvider>
        <SyncProvider>
          <RouterProvider router={router} />
        </SyncProvider>
      </ShiftProvider>
    </QueryClientProvider>
  </StrictMode>,
)
