export const SYNC_COMMANDS = [
  'sale.create',
  'sale.void',
  'sale.refund',
  'payment.verify',
  'catalog.upsert',
  'catalog.delete',
  'outlet.update',
  'tax.update',
  'stock.adjust',
  'shift.open',
  'shift.close',
  'shift.cash_movement',
] as const

export type SyncCommandType = (typeof SYNC_COMMANDS)[number]

export type OutboxStatus = 'pending' | 'in_flight' | 'retry' | 'acked' | 'failed'

export interface SyncCommand<TPayload = unknown> {
  readonly id: string
  readonly type: SyncCommandType
  readonly businessId: string
  readonly deviceId: string
  readonly occurredAt: number
  readonly payload: TPayload
}

export interface OutboxEntry<TPayload = unknown> {
  readonly id: string
  readonly command: SyncCommand<TPayload>
  readonly status: OutboxStatus
  readonly attempts: number
  readonly nextRetryAt?: number
  readonly lastError?: string
}

export interface BackoffOptions {
  readonly baseMs?: number
  readonly maxMs?: number
  readonly jitter?: number
  readonly random?: () => number
}

const DEFAULT_BASE_MS = 1_000
const DEFAULT_MAX_MS = 5 * 60_000
const DEFAULT_JITTER = 0.2

/**
 * Exponential backoff with jitter. Attempt 1 returns roughly baseMs,
 * attempt 2 roughly 2x, and so on until maxMs.
 */
export function backoffDelay(attempt: number, options: BackoffOptions = {}): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error(`attempt must be a positive integer, got ${attempt}`)
  }

  const base = options.baseMs ?? DEFAULT_BASE_MS
  const max = options.maxMs ?? DEFAULT_MAX_MS
  const jitter = options.jitter ?? DEFAULT_JITTER
  const random = options.random ?? Math.random

  if (!Number.isFinite(base) || base <= 0) throw new Error('baseMs must be positive')
  if (!Number.isFinite(max) || max < base) throw new Error('maxMs must be at least baseMs')
  if (!Number.isFinite(jitter) || jitter < 0 || jitter > 1) {
    throw new Error('jitter must be between 0 and 1')
  }

  const exponential = Math.min(max, base * 2 ** (attempt - 1))
  const factor = 1 - jitter + random() * jitter * 2
  return Math.max(0, Math.round(Math.min(max, exponential * factor)))
}

export function canRetry(entry: OutboxEntry, now: number, maxAttempts = 10): boolean {
  if (entry.status === 'acked' || entry.status === 'failed') return false
  if (entry.attempts >= maxAttempts) return false
  return (entry.nextRetryAt ?? 0) <= now
}

/** Catat kegagalan dan jadwalkan percobaan berikutnya. */
export function markAttempt(
  entry: OutboxEntry,
  error: string,
  now: number,
  options: BackoffOptions & { readonly maxAttempts?: number } = {},
): OutboxEntry {
  const attempts = entry.attempts + 1
  const maxAttempts = options.maxAttempts ?? 10
  const exhausted = attempts >= maxAttempts

  return {
    ...entry,
    attempts,
    status: exhausted ? 'failed' : 'retry',
    lastError: error,
    nextRetryAt: exhausted ? undefined : now + backoffDelay(attempts, options),
  }
}

export function markInFlight(entry: OutboxEntry): OutboxEntry {
  return { ...entry, status: 'in_flight' }
}

export function markAcked(entry: OutboxEntry): OutboxEntry {
  return { ...entry, status: 'acked', nextRetryAt: undefined, lastError: undefined }
}

export function markPending(entry: OutboxEntry): OutboxEntry {
  return { ...entry, status: 'pending' }
}
