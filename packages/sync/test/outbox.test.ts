import { describe, expect, it } from 'vitest'
import {
  backoffDelay,
  canRetry,
  markAcked,
  markAttempt,
  markInFlight,
  type OutboxEntry,
  type SyncCommand,
} from '../src/index.ts'

const command: SyncCommand<{ orderId: string }> = {
  id: 'm1',
  type: 'sale.create',
  businessId: 'b1',
  deviceId: 'd1',
  occurredAt: 1_800_000_000_000,
  payload: { orderId: 'o1' },
}

const entry: OutboxEntry<{ orderId: string }> = {
  id: 'm1',
  command,
  status: 'pending',
  attempts: 0,
}

describe('backoff', () => {
  it('grows exponentially and respects the cap', () => {
    const options = { baseMs: 1_000, maxMs: 30_000, jitter: 0, random: () => 0.5 }
    expect(backoffDelay(1, options)).toBe(1_000)
    expect(backoffDelay(2, options)).toBe(2_000)
    expect(backoffDelay(3, options)).toBe(4_000)
    expect(backoffDelay(20, options)).toBe(30_000)
  })

  it('keeps jitter inside the configured band', () => {
    const low = backoffDelay(3, { baseMs: 1_000, maxMs: 60_000, jitter: 0.2, random: () => 0 })
    const high = backoffDelay(3, { baseMs: 1_000, maxMs: 60_000, jitter: 0.2, random: () => 1 })
    expect(low).toBe(3_200)
    expect(high).toBe(4_800)
  })

  it('rejects invalid options', () => {
    expect(() => backoffDelay(0)).toThrow()
    expect(() => backoffDelay(1, { baseMs: 0 })).toThrow()
    expect(() => backoffDelay(1, { maxMs: 10 })).toThrow()
    expect(() => backoffDelay(1, { jitter: 2 })).toThrow()
  })
})

describe('outbox transitions', () => {
  it('retries until max attempts then fails', () => {
    let current = markInFlight(entry)
    current = markAttempt(current, 'offline', 1_000, { maxAttempts: 2, jitter: 0 })
    expect(current.status).toBe('retry')
    expect(current.attempts).toBe(1)
    expect(current.nextRetryAt).toBe(2_000)

    current = markAttempt(current, 'offline', 2_000, { maxAttempts: 2, jitter: 0 })
    expect(current.status).toBe('failed')
    expect(current.nextRetryAt).toBeUndefined()
  })

  it('does not retry acked or exhausted entries', () => {
    expect(canRetry(markAcked(entry), 10_000)).toBe(false)
    expect(canRetry({ ...entry, attempts: 10 }, 10_000)).toBe(false)
    expect(canRetry(entry, 0)).toBe(true)
    expect(canRetry({ ...entry, nextRetryAt: 5_000 }, 4_999)).toBe(false)
  })
})
