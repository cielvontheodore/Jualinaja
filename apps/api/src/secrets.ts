import { createHash, randomBytes, randomInt } from 'node:crypto'

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function createDeviceToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Kode pairing 6 digit, termasuk leading zero. */
export function createPairingCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}
