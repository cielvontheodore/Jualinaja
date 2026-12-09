const ITERATIONS = 120_000
const KEY_LENGTH = 32

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    KEY_LENGTH * 8,
  )
  return new Uint8Array(bits)
}

export async function hashPin(pin: string): Promise<string> {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN harus 4–8 digit angka')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(pin, salt, ITERATIONS)
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number.parseInt(parts[1] ?? '', 10)
  const salt = fromBase64(parts[2] ?? '')
  const expected = fromBase64(parts[3] ?? '')
  if (!Number.isFinite(iterations) || salt.length === 0) return false
  const hash = await derive(pin, salt, iterations)
  if (hash.length !== expected.length) return false
  let diff = 0
  for (let index = 0; index < hash.length; index += 1) {
    diff |= (hash[index] ?? 0) ^ (expected[index] ?? 0)
  }
  return diff === 0
}
