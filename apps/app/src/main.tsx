import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ShiftProvider } from './components/shift-context'
import { SyncProvider } from './components/sync-provider'
import { router } from './router'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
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
