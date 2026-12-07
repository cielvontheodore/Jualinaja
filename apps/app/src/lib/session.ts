import { DEMO_BUSINESS_ID, DEMO_DEVICE_ID, DEMO_OUTLET_ID, DEMO_USER_ID } from '@jualinaja/db'

/**
 * Sesi demo sampai autentikasi (F4) ada. Nilai cocok dengan seed.
 */
export const SESSION = {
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
  roundingTo: 100,
  demoPin: '1234',
} as const
