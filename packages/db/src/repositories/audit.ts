import { uuidv7 } from '@jualinaja/core'
import { and, desc, eq } from 'drizzle-orm'
import type { Database } from '../database.ts'
import type { Orm } from '../orm.ts'
import { auditLogs } from '../schema.ts'

export interface AuditInput {
  readonly businessId: string
  readonly outletId?: string | null
  readonly userId?: string | null
  readonly action: string
  readonly entity: string
  readonly entityId?: string | null
  readonly detail?: Record<string, unknown> | null
  readonly now?: number
}

/** Tulis audit di dalam transaksi yang sama dengan perubahan domain. */
export async function writeAudit(orm: Orm, input: AuditInput): Promise<void> {
  const now = input.now ?? Date.now()
  await orm.insert(auditLogs).values({
    id: uuidv7(now),
    businessId: input.businessId,
    outletId: input.outletId ?? null,
    userId: input.userId ?? null,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId ?? null,
    detail: input.detail ?? null,
    createdAt: now,
  })
}

export interface AuditRow {
  readonly id: string
  readonly userId: string | null
  readonly action: string
  readonly entity: string
  readonly entityId: string | null
  readonly detail: Record<string, unknown> | null
  readonly createdAt: number
}

export async function listAuditLogs(
  database: Database,
  input: { readonly businessId: string; readonly limit?: number },
): Promise<AuditRow[]> {
  return database.orm
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      detail: auditLogs.detail,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(eq(auditLogs.businessId, input.businessId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(input.limit ?? 100)
}

export async function listAuditForEntity(
  database: Database,
  input: { readonly businessId: string; readonly entity: string; readonly entityId: string },
): Promise<AuditRow[]> {
  return database.orm
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      detail: auditLogs.detail,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.businessId, input.businessId),
        eq(auditLogs.entity, input.entity),
        eq(auditLogs.entityId, input.entityId),
      ),
    )
    .orderBy(desc(auditLogs.createdAt))
}
