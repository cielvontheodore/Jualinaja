type SyncEventListener = () => void

const listeners = new Map<string, Set<SyncEventListener>>()

export function subscribeSyncEvents(businessId: string, listener: SyncEventListener): () => void {
  const current = listeners.get(businessId) ?? new Set<SyncEventListener>()
  current.add(listener)
  listeners.set(businessId, current)
  return () => {
    current.delete(listener)
    if (current.size === 0) listeners.delete(businessId)
  }
}

export function emitSyncEvent(businessId: string): void {
  const current = listeners.get(businessId)
  if (!current) return
  for (const listener of current) listener()
}
