import { applyBootstrap, setSyncCursor } from '@jualinaja/db'
import { getDatabase } from '../../db'
import { saveSession } from '../session'
import { claimPairing, fetchBootstrap } from './api'
import { saveSyncConfig } from './config'
import { cursorKey } from './engine'

function deviceCode(deviceId: string): string {
  return `D${deviceId.replace(/-/g, '').slice(-3).toUpperCase()}`
}

export interface ActivateInput {
  readonly serverUrl: string
  readonly code: string
  readonly deviceName: string
}

/**
 * Tukar kode pairing, unduh bootstrap, lalu tulis sesi + konfigurasi sync.
 * Pemanggil harus reload halaman setelah ini supaya SESSION dan query key baru.
 */
export async function activateDevice(input: ActivateInput): Promise<void> {
  const paired = await claimPairing(input.serverUrl, {
    code: input.code,
    name: input.deviceName,
    platform: 'web',
  })

  const bootstrap = await fetchBootstrap(input.serverUrl, paired.token)
  if (!bootstrap.business) throw new Error('Server tidak mengembalikan data bisnis')

  const database = await getDatabase()
  await applyBootstrap(database, bootstrap, paired.outletId)

  const outlet = bootstrap.outlets.find((item) => item.id === paired.outletId)
  const user = bootstrap.users.find((item) => item.status === 'active') ?? bootstrap.users[0]
  if (!user) throw new Error('Bisnis belum punya user aktif')

  await setSyncCursor(database, bootstrap.cursor, Date.now(), cursorKey(paired.businessId))

  saveSyncConfig({
    serverUrl: input.serverUrl,
    token: paired.token,
    deviceId: paired.deviceId,
    deviceName: paired.deviceName,
    businessId: paired.businessId,
    outletId: paired.outletId,
    userId: user.id,
    connectedAt: Date.now(),
    lastSyncAt: Date.now(),
  })

  saveSession({
    businessId: paired.businessId,
    outletId: paired.outletId,
    deviceId: paired.deviceId,
    userId: user.id,
    outletCode: outlet?.code ?? 'OUT',
    deviceCode: deviceCode(paired.deviceId),
    timeZone: bootstrap.business.timezone,
    outletName: outlet?.name ?? bootstrap.business.name,
    outletAddress: outlet?.address ?? '',
    cashierName: user.name,
    role: 'owner',
    roundingTo: outlet?.roundingTo ?? 100,
    demoPin: '1234',
  })
}
