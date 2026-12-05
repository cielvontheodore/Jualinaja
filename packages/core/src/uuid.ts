interface CryptoLike {
  getRandomValues<T extends Uint8Array>(array: T): T
}

function cryptoApi(): CryptoLike {
  const api = (globalThis as { crypto?: CryptoLike }).crypto
  if (!api) throw new Error('crypto.getRandomValues is not available')
  return api
}

function hex(byte: number): string {
  return byte.toString(16).padStart(2, '0')
}

/**
 * UUIDv7 dari client: 48 bit timestamp milidetik + 74 bit acak.
 * Sortable berdasarkan waktu, aman dibuat offline tanpa koordinasi server.
 */
export function uuidv7(now: number = Date.now()): string {
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error(`timestamp must be a non-negative safe integer, got ${now}`)
  }

  const bytes = new Uint8Array(16)
  cryptoApi().getRandomValues(bytes)

  let timestamp = BigInt(now)
  for (let index = 5; index >= 0; index--) {
    bytes[index] = Number(timestamp & 0xffn)
    timestamp >>= 8n
  }

  const versionByte = bytes[6]
  const variantByte = bytes[8]
  if (versionByte === undefined || variantByte === undefined) {
    throw new Error('Failed to build UUID bytes')
  }
  bytes[6] = (versionByte & 0x0f) | 0x70
  bytes[8] = (variantByte & 0x3f) | 0x80

  const parts: string[] = []
  for (const byte of bytes) parts.push(hex(byte))
  const value = parts.join('')

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32),
  ].join('-')
}

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function isUuidV7(value: string): boolean {
  return UUID_V7.test(value)
}
