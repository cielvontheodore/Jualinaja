import {
  type ActiveShift,
  getActiveShift,
  getOrderDetail,
  listRecentOrders,
  type OrderDetail,
  type RecentOrder,
  type RefundSaleInput,
  type RefundSaleResult,
  refundSale,
} from '@jualinaja/db'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getDatabase } from '../db'
import type { PrinterConfig } from './printer'
import { loadPrinterConfig } from './printer'
import { loadQrisConfig, type QrisConfig } from './qris'
import { SESSION } from './session'

export const queryKeys = {
  shift: ['shift', SESSION.deviceId] as const,
  outbox: ['outbox'] as const,
  outboxEntries: (limit: number) => ['outbox', 'entries', limit] as const,
  outboxSummary: ['outbox', 'summary'] as const,
  orders: ['orders', SESSION.outletId] as const,
  order: (id: string) => ['order', id] as const,
  catalog: ['catalog', SESSION.outletId] as const,
  printer: ['printer', SESSION.deviceId] as const,
  qris: ['qris', SESSION.outletId] as const,
}

export function usePrinterConfig() {
  return useQuery<PrinterConfig>({
    queryKey: queryKeys.printer,
    queryFn: loadPrinterConfig,
  })
}

export function useQrisConfig() {
  return useQuery<QrisConfig | null>({
    queryKey: queryKeys.qris,
    queryFn: loadQrisConfig,
  })
}

export function useRefundSale() {
  const queryClient = useQueryClient()
  return useMutation<RefundSaleResult, Error, RefundSaleInput>({
    mutationFn: async (input) => {
      const database = await getDatabase()
      return refundSale(database, input)
    },
    onSuccess: async (_result, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.orders }),
        queryClient.invalidateQueries({ queryKey: queryKeys.order(input.orderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.shift }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useActiveShift() {
  return useQuery<ActiveShift | null>({
    queryKey: queryKeys.shift,
    queryFn: async () => {
      const database = await getDatabase()
      return getActiveShift(database, { deviceId: SESSION.deviceId })
    },
  })
}

export function useOutboxCount() {
  return useQuery<number>({
    queryKey: queryKeys.outbox,
    queryFn: async () => {
      const database = await getDatabase()
      const rows = await database.driver.all<{ count: number }>(
        "SELECT count(*) AS count FROM outbox WHERE status IN ('pending', 'retry', 'in_flight')",
      )
      return rows[0]?.count ?? 0
    },
  })
}

export interface OutboxRow {
  readonly id: string
  readonly type: string
  readonly status: string
  readonly attempts: number
  readonly lastError: string | null
  readonly createdAt: number
}

export function useOutboxEntries(limit = 50) {
  return useQuery<OutboxRow[]>({
    queryKey: queryKeys.outboxEntries(limit),
    queryFn: async () => {
      const database = await getDatabase()
      const rows = await database.driver.all<{
        id: string
        type: string
        status: string
        attempts: number
        lastError: string | null
        createdAt: number
      }>(
        `SELECT id, type, status, attempts, last_error AS lastError, created_at AS createdAt
         FROM outbox
         ORDER BY created_at DESC
         LIMIT ?`,
        [limit],
      )
      return rows
    },
  })
}

export function useOutboxSummary() {
  return useQuery<Record<string, number>>({
    queryKey: queryKeys.outboxSummary,
    queryFn: async () => {
      const database = await getDatabase()
      const rows = await database.driver.all<{ status: string; count: number }>(
        'SELECT status, count(*) AS count FROM outbox GROUP BY status',
      )
      return Object.fromEntries(rows.map((row) => [row.status, row.count]))
    },
  })
}

export function useRecentOrders(limit = 30) {
  return useQuery<RecentOrder[]>({
    queryKey: [...queryKeys.orders, limit],
    queryFn: async () => {
      const database = await getDatabase()
      return listRecentOrders(database, {
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
        limit,
      })
    },
  })
}

export function useOrderDetail(orderId: string | null) {
  return useQuery<OrderDetail | null>({
    queryKey: orderId ? queryKeys.order(orderId) : ['order', 'none'],
    enabled: orderId !== null,
    queryFn: async () => {
      if (!orderId) return null
      const database = await getDatabase()
      return getOrderDetail(database, orderId)
    },
  })
}
