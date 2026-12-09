import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '@jualinaja/db'

export interface AppSession {
  readonly businessId: string
  readonly outletId: string
  readonly deviceId: string
  readonly userId: string
  readonly outletCode: string
  readonly deviceCode: string
  readonly timeZone: string
  readonly outletName: string
  readonly outletAddress: string
  readonly cashierName: string
  readonly role: 'owner' | 'admin' | 'cashier' | 'viewer'
  readonly roundingTo: number
  readonly demoPin: string
}

const SESSION_KEY = 'jualinaja.session.v1'

const DEMO_SESSION: AppSession = {
  businessId: DEMO_BUSINESS_ID,
  outletId: DEMO_OUTLET_ID,
  deviceId: DEMO_DEVICE_ID,
  userId: DEMO_USER_ID,
  outletCode: 'TKO',
  deviceCode: 'KSR1',
  timeZone: 'Asia/Jakarta',
  outletName: 'Toko Contoh',
  outletAddress: 'Jl. Melati No. 12',
  cashierName: 'Rina',
  role: 'owner',
  roundingTo: 100,
  demoPin: '1234',
}

function readStoredSession(): AppSession | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AppSession>
    if (
      typeof parsed.businessId !== 'string' ||
      typeof parsed.outletId !== 'string' ||
      typeof parsed.deviceId !== 'string' ||
      typeof parsed.userId !== 'string'
    ) {
      return null
    }
    return { ...DEMO_SESSION, ...parsed }
  } catch {
    return null
  }
}

/**
 * Sesi demo sampai login/pairing. Setelah perangkat dipasangkan, sesi disimpan
 * di localStorage lalu app di-reload agar semua query memakai ID bisnis baru.
 */
export const SESSION: AppSession = readStoredSession() ?? DEMO_SESSION

export function saveSession(session: AppSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearStoredSession(): void {
  localStorage.removeItem(SESSION_KEY)
}
