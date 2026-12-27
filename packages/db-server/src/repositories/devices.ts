import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import type { ServerOrm } from '../database.ts'
import { devicePairings, devices } from '../schema.ts'

export interface CreatePairingInput {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly codeHash: string
  readonly name: string | null
  readonly platform: 'web' | 'tauri' | 'capacitor'
  readonly createdBy: string
  readonly expiresAt: number
  readonly now?: number
}

export async function createDevicePairing(
  orm: ServerOrm,
  input: CreatePairingInput,
): Promise<void> {
  const now = input.now ?? Date.now()
  await orm.insert(devicePairings).values({
    id: input.id,
    businessId: input.businessId,
    outletId: input.outletId,
    codeHash: input.codeHash,
    name: input.name,
    platform: input.platform,
    createdBy: input.createdBy,
    status: 'pending',
    expiresAt: input.expiresAt,
    createdAt: now,
  })
}

export async function hasPendingPairingCodeHash(
  orm: ServerOrm,
  codeHash: string,
  now = Date.now(),
): Promise<boolean> {
  const [row] = await orm
    .select({ id: devicePairings.id })
    .from(devicePairings)
    .where(
      and(
        eq(devicePairings.codeHash, codeHash),
        eq(devicePairings.status, 'pending'),
        gt(devicePairings.expiresAt, now),
      ),
    )
    .limit(1)
  return Boolean(row)
}

export interface ConsumePairingInput {
  readonly codeHash: string
  readonly deviceId: string
  readonly tokenHash: string
  readonly name: string
  readonly platform: 'web' | 'tauri' | 'capacitor'
  readonly appVersion?: string | null
  readonly now?: number
}

export interface PairedDevice {
  readonly deviceId: string
  readonly businessId: string
  readonly outletId: string
  readonly name: string
}

/**
 * Pakai kode pairing sekali pakai dan daftarkan device aktif.
 * Mengembalikan null kalau kode tidak ada, sudah dipakai, atau kedaluwarsa.
 */
export async function consumeDevicePairing(
  orm: ServerOrm,
  input: ConsumePairingInput,
): Promise<PairedDevice | null> {
  const now = input.now ?? Date.now()

  return orm.transaction(async (tx) => {
    const [pairing] = await tx
      .select()
      .from(devicePairings)
      .where(
        and(
          eq(devicePairings.codeHash, input.codeHash),
          eq(devicePairings.status, 'pending'),
          gt(devicePairings.expiresAt, now),
        ),
      )
      .limit(1)

    if (!pairing) return null

    const [claimed] = await tx
      .update(devicePairings)
      .set({ status: 'consumed', consumedAt: now })
      .where(and(eq(devicePairings.id, pairing.id), eq(devicePairings.status, 'pending')))
      .returning({ id: devicePairings.id })

    if (!claimed) return null

    await tx.insert(devices).values({
      id: input.deviceId,
      businessId: pairing.businessId,
      outletId: pairing.outletId,
      name: input.name,
      platform: input.platform,
      appVersion: input.appVersion ?? null,
      status: 'active',
      tokenHash: input.tokenHash,
      pairedAt: now,
      lastSeenAt: now,
      createdAt: now,
    })

    await tx
      .update(devicePairings)
      .set({ deviceId: input.deviceId })
      .where(eq(devicePairings.id, pairing.id))

    return {
      deviceId: input.deviceId,
      businessId: pairing.businessId,
      outletId: pairing.outletId,
      name: input.name,
    }
  })
}

export interface ActiveDevice {
  readonly id: string
  readonly businessId: string
  readonly outletId: string
  readonly name: string
  readonly platform: 'web' | 'tauri' | 'capacitor'
}

export async function findActiveDeviceByTokenHash(
  orm: ServerOrm,
  tokenHash: string,
): Promise<ActiveDevice | null> {
  const [device] = await orm
    .select({
      id: devices.id,
      businessId: devices.businessId,
      outletId: devices.outletId,
      name: devices.name,
      platform: devices.platform,
    })
    .from(devices)
    .where(
      and(
        eq(devices.tokenHash, tokenHash),
        eq(devices.status, 'active'),
        isNull(devices.revokedAt),
      ),
    )
    .limit(1)

  return device ?? null
}

export interface DeviceSummary {
  readonly id: string
  readonly name: string
  readonly platform: string
  readonly status: string
  readonly outletId: string
  readonly lastSeenAt: number | null
  readonly createdAt: number
}

export async function listDevices(orm: ServerOrm, businessId: string): Promise<DeviceSummary[]> {
  return orm
    .select({
      id: devices.id,
      name: devices.name,
      platform: devices.platform,
      status: devices.status,
      outletId: devices.outletId,
      lastSeenAt: devices.lastSeenAt,
      createdAt: devices.createdAt,
    })
    .from(devices)
    .where(eq(devices.businessId, businessId))
    .orderBy(desc(devices.createdAt))
}

export async function revokeDevice(
  orm: ServerOrm,
  input: { readonly deviceId: string; readonly businessId: string; readonly now?: number },
): Promise<boolean> {
  const now = input.now ?? Date.now()
  const result = await orm
    .update(devices)
    .set({ status: 'revoked', revokedAt: now })
    .where(
      and(
        eq(devices.id, input.deviceId),
        eq(devices.businessId, input.businessId),
        eq(devices.status, 'active'),
      ),
    )
    .returning({ id: devices.id })
  return result.length > 0
}

export async function touchDevice(orm: ServerOrm, deviceId: string): Promise<void> {
  await orm.update(devices).set({ lastSeenAt: Date.now() }).where(eq(devices.id, deviceId))
}
