import {
  type ActiveShift,
  getActiveShift,
  getOrderDetail,
  listRecentOrders,
  type OrderDetail,
  type RecentOrder,
} from '@jualinaja/db'
import { useQuery } from '@tanstack/react-query'
import { getDatabase } from '../db'
import { SESSION } from './session'

export const queryKeys = {
  shift: ['shift', SESSION.deviceId] as const,
  outbox: ['outbox', SESSION.businessId] as const,
  orders: ['orders', SESSION.outletId] as const,
  order: (id: string) => ['order', id] as const,
  catalog: ['catalog', SESSION.outletId] as const,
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
