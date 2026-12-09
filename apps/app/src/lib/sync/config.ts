export interface SyncConfig {
  readonly serverUrl: string
  readonly token: string
  readonly deviceId: string
  readonly deviceName: string
  readonly businessId: string
  readonly outletId: string
  readonly userId: string | null
  readonly connectedAt: number
  readonly lastSyncAt: number | null
}

const KEY = 'jualinaja.sync.v1'

export function loadSyncConfig(): SyncConfig | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SyncConfig>
    if (
      typeof parsed.token !== 'string' ||
      typeof parsed.deviceId !== 'string' ||
      typeof parsed.businessId !== 'string' ||
      typeof parsed.outletId !== 'string'
    ) {
      return null
    }
    return {
      serverUrl: parsed.serverUrl ?? '',
      token: parsed.token,
      deviceId: parsed.deviceId,
      deviceName: parsed.deviceName ?? 'Perangkat ini',
      businessId: parsed.businessId,
      outletId: parsed.outletId,
      userId: parsed.userId ?? null,
      connectedAt: parsed.connectedAt ?? Date.now(),
      lastSyncAt: parsed.lastSyncAt ?? null,
    }
  } catch {
    return null
  }
}

export function saveSyncConfig(config: SyncConfig): void {
  localStorage.setItem(KEY, JSON.stringify(config))
}

export function updateSyncConfig(patch: Partial<SyncConfig>): SyncConfig | null {
  const current = loadSyncConfig()
  if (!current) return null
  const next = { ...current, ...patch }
  saveSyncConfig(next)
  return next
}

export function clearSyncConfig(): void {
  localStorage.removeItem(KEY)
}
