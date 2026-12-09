import { changeLog } from '../schema.ts'
import { emitSyncEvent } from './events.ts'
import type { ChangeLogEntry, ServerTx } from './types.ts'

export async function appendChangeLog(tx: ServerTx, entry: ChangeLogEntry): Promise<void> {
  await tx.insert(changeLog).values({
    businessId: entry.businessId,
    outletId: entry.outletId ?? null,
    entity: entry.entity,
    rowId: entry.rowId,
    op: entry.op,
    version: entry.version ?? null,
    payload: entry.payload ?? null,
    deviceId: entry.deviceId ?? null,
    createdAt: entry.now,
  })
  emitSyncEvent(entry.businessId)
}
