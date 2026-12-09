import { and, asc, eq, inArray, isNull, lte, or } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { outbox, syncState } from '../schema.ts'

export interface OutboxSyncRow {
  readonly id: string
  readonly businessId: string | null
  readonly mutationId: string
  readonly type: string
  readonly payload: Record<string, unknown>
  readonly status: string
  readonly attempts: number
  readonly nextRetryAt: number | null
  readonly createdAt: number
}

export async function listOutboxForSync(
  database: Database,
  input: { readonly businessId: string; readonly now?: number; readonly limit?: number },
): Promise<OutboxSyncRow[]> {
  const now = input.now ?? Date.now()
  return database.orm
    .select({
      id: outbox.id,
      businessId: outbox.businessId,
      mutationId: outbox.mutationId,
      type: outbox.type,
      payload: outbox.payload,
      status: outbox.status,
      attempts: outbox.attempts,
      nextRetryAt: outbox.nextRetryAt,
      createdAt: outbox.createdAt,
    })
    .from(outbox)
    .where(
      and(
        eq(outbox.businessId, input.businessId),
        inArray(outbox.status, ['pending', 'retry']),
        or(isNull(outbox.nextRetryAt), lte(outbox.nextRetryAt, now)),
      ),
    )
    .orderBy(asc(outbox.createdAt))
    .limit(input.limit ?? 50)
}

export async function markOutboxStatus(
  database: Database,
  input: {
    readonly id: string
    readonly status: 'acked' | 'failed' | 'retry'
    readonly attempts: number
    readonly lastError?: string | null
    readonly nextRetryAt?: number | null
    readonly now?: number
  },
): Promise<void> {
  await database.orm
    .update(outbox)
    .set({
      status: input.status,
      attempts: input.attempts,
      lastError: input.lastError ?? null,
      nextRetryAt: input.nextRetryAt ?? null,
      updatedAt: input.now ?? Date.now(),
    })
    .where(eq(outbox.id, input.id))
}

export async function getSyncCursor(database: Database, key = 'sync'): Promise<number> {
  const [row] = await database.orm
    .select({ cursor: syncState.cursor })
    .from(syncState)
    .where(eq(syncState.key, key))
    .limit(1)
  return row?.cursor ?? 0
}

export async function setSyncCursor(
  database: Database,
  cursor: number,
  now = Date.now(),
  key = 'sync',
): Promise<void> {
  await database.orm
    .insert(syncState)
    .values({ key, cursor, lastSyncAt: now })
    .onConflictDoUpdate({
      target: syncState.key,
      set: { cursor, lastSyncAt: now },
    })
}
