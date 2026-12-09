import type { ServerOrm } from '../database.ts'

export type ServerTx = Parameters<Parameters<ServerOrm['transaction']>[0]>[0]

export interface ChangeLogEntry {
  readonly businessId: string
  readonly outletId?: string | null
  readonly entity: string
  readonly rowId: string
  readonly op: 'insert' | 'update' | 'delete'
  readonly version?: number | null
  readonly payload?: Record<string, unknown> | null
  readonly deviceId?: string | null
  readonly now: number
}
