import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { getDatabase } from '../db'
import { loadSyncConfig } from '../lib/sync/config'
import { runSync, type SyncRunResult } from '../lib/sync/engine'

interface SyncContextValue {
  readonly running: boolean
  readonly lastResult: SyncRunResult | null
  readonly syncNow: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue>({
  running: false,
  lastResult: null,
  syncNow: async () => undefined,
})

export function useSync() {
  return useContext(SyncContext)
}

export function SyncProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient()
  const [running, setRunning] = useState(false)
  const [lastResult, setLastResult] = useState<SyncRunResult | null>(null)
  const timerRef = useRef<number | null>(null)

  const syncNow = useCallback(async () => {
    if (!loadSyncConfig()) return
    setRunning(true)
    try {
      const result = await runSync()
      setLastResult(result)
      if (!result.skipped) await queryClient.invalidateQueries()
    } finally {
      setRunning(false)
    }
  }, [queryClient])

  useEffect(() => {
    if (!loadSyncConfig()) return
    void syncNow()
    function schedule(delay = 800) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        void syncNow()
      }, delay)
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void syncNow()
    }, 30_000)

    function onOnline() {
      schedule(200)
    }
    function onVisible() {
      if (document.visibilityState === 'visible') schedule(300)
    }

    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)

    let unsubscribe: (() => void) | null = null
    void getDatabase().then((database) => {
      unsubscribe = database.events.subscribe((event) => {
        if (
          event === 'outbox.changed' ||
          event === 'orders.changed' ||
          event === 'shifts.changed'
        ) {
          schedule()
        }
      })
    })

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      unsubscribe?.()
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [syncNow])

  useEffect(() => {
    const config = loadSyncConfig()
    if (!config) return

    let stopped = false
    let controller: AbortController | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    async function connect() {
      controller = new AbortController()
      try {
        const response = await fetch(`${config?.serverUrl ?? ''}/v1/sync/stream`, {
          headers: { authorization: `Bearer ${config?.token ?? ''}` },
          signal: controller.signal,
        })
        if (!response.ok || !response.body) throw new Error('SSE gagal')

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (!stopped) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          if (buffer.includes('event: change')) {
            buffer = ''
            if (debounceTimer !== null) clearTimeout(debounceTimer)
            debounceTimer = setTimeout(() => {
              void syncNow()
            }, 250)
          }
          if (buffer.length > 8192) buffer = buffer.slice(-4096)
        }
      } catch {
        // Sambungan putus; coba lagi di bawah.
      }

      if (!stopped) {
        retryTimer = setTimeout(() => {
          void connect()
        }, 5_000)
      }
    }

    void connect()

    return () => {
      stopped = true
      controller?.abort()
      if (retryTimer !== null) clearTimeout(retryTimer)
      if (debounceTimer !== null) clearTimeout(debounceTimer)
    }
  }, [syncNow])

  return (
    <SyncContext.Provider value={{ running, lastResult, syncNow }}>{children}</SyncContext.Provider>
  )
}
