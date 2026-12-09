import { uuidv7 } from '@jualinaja/core'
import {
  applySyncChange,
  getSyncCursor,
  listOutboxForSync,
  markOutboxStatus,
  setSyncCursor,
  storeSyncConflict,
} from '@jualinaja/db'
import type { SyncCommandEnvelope } from '@jualinaja/shared'
import { backoffDelay } from '@jualinaja/sync'
import { getDatabase } from '../../db'
import { type PushResult, pullChanges, pushMutations } from './api'
import { loadSyncConfig, type SyncConfig, updateSyncConfig } from './config'

const MAX_ATTEMPTS = 10
const PULL_PAGES = 10

export interface SyncRunResult {
  readonly skipped: boolean
  readonly pushed: number
  readonly pulled: number
  readonly conflicts: number
  readonly error?: string
}

let running: Promise<SyncRunResult> | null = null

export function cursorKey(businessId: string): string {
  return `sync:${businessId}`
}

async function pushOutbox(config: SyncConfig): Promise<{
  pushed: number
  conflicts: number
  error?: string
}> {
  const database = await getDatabase()
  const rows = await listOutboxForSync(database, {
    businessId: config.businessId,
    limit: 50,
  })
  if (rows.length === 0) return { pushed: 0, conflicts: 0 }

  const mutations: SyncCommandEnvelope[] = rows.map((row) => ({
    id: row.mutationId,
    type: row.type as SyncCommandEnvelope['type'],
    businessId: config.businessId,
    deviceId: config.deviceId,
    occurredAt: row.createdAt,
    payload: row.payload,
  }))

  let result: { results: PushResult[] }
  try {
    result = await pushMutations(config.serverUrl, config.token, mutations)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim outbox'
    for (const row of rows) {
      const attempts = row.attempts + 1
      const exhausted = attempts >= MAX_ATTEMPTS
      await markOutboxStatus(database, {
        id: row.id,
        status: exhausted ? 'failed' : 'retry',
        attempts,
        lastError: message,
        nextRetryAt: exhausted ? null : Date.now() + backoffDelay(attempts),
      })
    }
    return { pushed: 0, conflicts: 0, error: message }
  }

  const byId = new Map(result.results.map((item) => [item.id, item]))
  let pushed = 0
  let conflicts = 0

  for (const row of rows) {
    const outcome = byId.get(row.mutationId)
    if (!outcome) continue

    if (outcome.status === 'applied' || outcome.status === 'duplicate') {
      await markOutboxStatus(database, {
        id: row.id,
        status: 'acked',
        attempts: row.attempts + 1,
      })
      pushed += 1
      continue
    }

    await markOutboxStatus(database, {
      id: row.id,
      status: 'failed',
      attempts: row.attempts + 1,
      lastError: outcome.message ?? outcome.code ?? 'Ditolak server',
    })

    if (outcome.status === 'conflict') {
      conflicts += 1
      await storeSyncConflict(database, {
        id: uuidv7(),
        mutationId: row.mutationId,
        entity: String((outcome.data as { entity?: string } | undefined)?.entity ?? row.type),
        rowId:
          typeof (outcome.data as { rowId?: string } | undefined)?.rowId === 'string'
            ? (outcome.data as { rowId: string }).rowId
            : null,
        code: outcome.code ?? 'CONFLICT',
        message: outcome.message ?? null,
        local: { mutationId: row.mutationId, type: row.type, payload: row.payload },
        remote: outcome.data ?? null,
      })
    }
  }

  return { pushed, conflicts }
}

async function pullIntoLocal(config: SyncConfig): Promise<{ pulled: number; conflicts: number }> {
  const database = await getDatabase()
  let cursor = await getSyncCursor(database, cursorKey(config.businessId))
  let pulled = 0
  let conflicts = 0

  for (let page = 0; page < PULL_PAGES; page += 1) {
    const result = await pullChanges(config.serverUrl, config.token, cursor)
    for (const change of result.changes) {
      try {
        await applySyncChange(database, {
          businessId: config.businessId,
          entity: change.entity,
          rowId: change.rowId,
          op: change.op,
          version: change.version,
          payload: change.payload,
        })
      } catch (error) {
        conflicts += 1
        await storeSyncConflict(database, {
          id: uuidv7(),
          mutationId: `pull-${change.seq}`,
          entity: change.entity,
          rowId: change.rowId,
          code: 'APPLY_FAILED',
          message: error instanceof Error ? error.message : 'Gagal menerapkan perubahan',
          local: null,
          remote: change.payload,
        })
      }
      pulled += 1
    }

    cursor = result.nextCursor
    await setSyncCursor(database, cursor, Date.now(), cursorKey(config.businessId))
    if (!result.hasMore) break
  }

  return { pulled, conflicts }
}

export function runSync(): Promise<SyncRunResult> {
  if (running) return running

  running = (async (): Promise<SyncRunResult> => {
    const config = loadSyncConfig()
    if (!config) return { skipped: true, pushed: 0, pulled: 0, conflicts: 0 }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { skipped: true, pushed: 0, pulled: 0, conflicts: 0, error: 'Offline' }
    }

    const push = await pushOutbox(config)
    if (push.error) {
      return { skipped: false, pushed: 0, pulled: 0, conflicts: push.conflicts, error: push.error }
    }

    try {
      const pull = await pullIntoLocal(config)
      updateSyncConfig({ lastSyncAt: Date.now() })
      return {
        skipped: false,
        pushed: push.pushed,
        pulled: pull.pulled,
        conflicts: push.conflicts + pull.conflicts,
      }
    } catch (error) {
      return {
        skipped: false,
        pushed: push.pushed,
        pulled: 0,
        conflicts: push.conflicts,
        error: error instanceof Error ? error.message : 'Gagal menarik perubahan',
      }
    }
  })().finally(() => {
    running = null
  })

  return running
}
