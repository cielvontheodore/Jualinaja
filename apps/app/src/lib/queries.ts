import {
  type ActiveShift,
  type ArchiveProductInput,
  type AuditRow,
  archiveProduct,
  type CashierReportRow,
  type CatalogCategory,
  type CatalogProduct,
  type CategoryReportRow,
  type CreateProductInput,
  createProduct,
  getActiveShift,
  getDefaultTaxRate,
  getInventoryValue,
  getOrderDetail,
  getOutlet,
  getPaymentBreakdown,
  getSalesByCashier,
  getSalesByCategory,
  getSalesByShift,
  getSalesSummary,
  getTopProducts,
  type InventoryValue,
  type LocalUser,
  listAuditLogs,
  listCategories,
  listLocalUsers,
  listProducts,
  listRecentOrders,
  listStockCountSheet,
  listStockMovements,
  listStockVariants,
  listSyncConflicts,
  type OrderDetail,
  type OutletSettings,
  type PaymentBreakdownRow,
  type ProductWriteResult,
  type RecentOrder,
  type RefundSaleInput,
  type RefundSaleResult,
  type ReportRange,
  recordStockCounts,
  refundSale,
  type SalesSummary,
  type ShiftReportRow,
  type StockCountItem,
  type StockMovementRow,
  type StoredConflict,
  type TaxRateSettings,
  type TopProductRow,
  type UpdateProductInput,
  updateDefaultTaxRate,
  updateOutlet,
  updateProduct,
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
  syncConflicts: ['sync', 'conflicts'] as const,
  inventory: ['inventory', SESSION.outletId] as const,
  stockMovements: ['stock-movements', SESSION.outletId] as const,
  stockSheet: ['stock-sheet', SESSION.outletId] as const,
  reports: (from: number, to: number, cashierId?: string) =>
    ['reports', SESSION.outletId, from, to, cashierId ?? 'all'] as const,
  localUsers: ['local-users', SESSION.businessId] as const,
  auditLogs: ['audit-logs', SESSION.businessId] as const,
  outlet: ['outlet', SESSION.outletId] as const,
  taxRate: ['tax-rate', SESSION.businessId] as const,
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

export function useSyncConflicts() {
  return useQuery<StoredConflict[]>({
    queryKey: queryKeys.syncConflicts,
    queryFn: async () => {
      const database = await getDatabase()
      return listSyncConflicts(database)
    },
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

export interface CatalogData {
  readonly products: readonly CatalogProduct[]
  readonly categories: readonly CatalogCategory[]
}

export function useCatalogData() {
  return useQuery<CatalogData>({
    queryKey: queryKeys.catalog,
    queryFn: async () => {
      const database = await getDatabase()
      const [products, categories] = await Promise.all([
        listProducts(database.orm, {
          businessId: SESSION.businessId,
          outletId: SESSION.outletId,
        }),
        listCategories(database.orm, SESSION.businessId),
      ])
      return { products, categories }
    },
  })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()
  return useMutation<ProductWriteResult, Error, CreateProductInput>({
    mutationFn: async (input) => {
      const database = await getDatabase()
      return createProduct(database, input)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()
  return useMutation<ProductWriteResult, Error, UpdateProductInput>({
    mutationFn: async (input) => {
      const database = await getDatabase()
      return updateProduct(database, input)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useArchiveProduct() {
  const queryClient = useQueryClient()
  return useMutation<ProductWriteResult, Error, ArchiveProductInput>({
    mutationFn: async (input) => {
      const database = await getDatabase()
      return archiveProduct(database, input)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useDefaultTaxRate() {
  return useQuery<TaxRateSettings | null>({
    queryKey: queryKeys.taxRate,
    queryFn: async () => {
      const database = await getDatabase()
      return getDefaultTaxRate(database, SESSION.businessId)
    },
  })
}

export function useUpdateTaxRate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      readonly taxRateId: string
      readonly baseVersion: number
      readonly name: string
      readonly rateBps: number
      readonly isInclusive: boolean
    }) => {
      const database = await getDatabase()
      return updateDefaultTaxRate(database, {
        businessId: SESSION.businessId,
        userId: SESSION.userId,
        ...input,
      })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.taxRate }),
        queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useOutletSettings() {
  return useQuery<OutletSettings | null>({
    queryKey: queryKeys.outlet,
    queryFn: async () => {
      const database = await getDatabase()
      return getOutlet(database, SESSION.outletId)
    },
  })
}

export function useUpdateOutlet() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      readonly baseVersion: number
      readonly name: string
      readonly address: string | null
      readonly phone: string | null
      readonly taxMode: 'inclusive' | 'exclusive'
      readonly serviceChargeBps: number
      readonly roundingTo: number
      readonly receiptSettings?: Record<string, unknown> | null
    }) => {
      const database = await getDatabase()
      return updateOutlet(database, {
        outletId: SESSION.outletId,
        businessId: SESSION.businessId,
        userId: SESSION.userId,
        ...input,
      })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.outlet }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useLocalUsers() {
  return useQuery<LocalUser[]>({
    queryKey: queryKeys.localUsers,
    queryFn: async () => {
      const database = await getDatabase()
      return listLocalUsers(database, SESSION.businessId)
    },
  })
}

export function useAuditLogs(limit = 100) {
  return useQuery<AuditRow[]>({
    queryKey: [...queryKeys.auditLogs, limit],
    queryFn: async () => {
      const database = await getDatabase()
      return listAuditLogs(database, { businessId: SESSION.businessId, limit })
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

export function useInventoryValue() {
  return useQuery<InventoryValue>({
    queryKey: queryKeys.inventory,
    queryFn: async () => {
      const database = await getDatabase()
      return getInventoryValue(database, {
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
      })
    },
  })
}

export function useStockMovements(limit = 100) {
  return useQuery<StockMovementRow[]>({
    queryKey: [...queryKeys.stockMovements, limit],
    queryFn: async () => {
      const database = await getDatabase()
      return listStockMovements(database, {
        outletId: SESSION.outletId,
        limit,
      })
    },
  })
}

export function useStockSheet() {
  return useQuery({
    queryKey: queryKeys.stockSheet,
    queryFn: async () => {
      const database = await getDatabase()
      const sheet = await listStockCountSheet(database, {
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
      })
      const productIds = sheet.map((row) => row.productId)
      const variantRows =
        productIds.length === 0
          ? []
          : await listStockVariants(database, {
              outletId: SESSION.outletId,
              productIds,
            })
      return {
        rows: sheet.map((row) => {
          const variants = variantRows.filter((variant) => variant.productId === row.productId)
          return { ...row, variants, variantCount: variants.length }
        }),
      }
    },
  })
}

export interface ReportData {
  readonly summary: SalesSummary
  readonly payments: readonly PaymentBreakdownRow[]
  readonly topProducts: readonly TopProductRow[]
  readonly cashiers: readonly CashierReportRow[]
  readonly categories: readonly CategoryReportRow[]
  readonly shifts: readonly ShiftReportRow[]
}

export function useReports(from: number, to: number, cashierId?: string) {
  return useQuery<ReportData>({
    queryKey: queryKeys.reports(from, to, cashierId),
    queryFn: async () => {
      const database = await getDatabase()
      const range: ReportRange = {
        outletId: SESSION.outletId,
        from,
        to,
        ...(cashierId ? { cashierId } : {}),
      }
      const [summary, payments, topProducts, cashiers, categories, shifts] = await Promise.all([
        getSalesSummary(database, range),
        getPaymentBreakdown(database, range),
        getTopProducts(database, range),
        getSalesByCashier(database, range),
        getSalesByCategory(database, range),
        getSalesByShift(database, range),
      ])
      return { summary, payments, topProducts, cashiers, categories, shifts }
    },
  })
}

export function useRecordStockCounts() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      readonly items: readonly StockCountItem[]
      readonly reason: string
      readonly type: 'adjustment' | 'opname'
    }) => {
      const database = await getDatabase()
      return recordStockCounts(database, {
        businessId: SESSION.businessId,
        outletId: SESSION.outletId,
        userId: SESSION.userId,
        reason: input.reason,
        type: input.type,
        items: input.items,
      })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.catalog }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stockMovements }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stockSheet }),
        queryClient.invalidateQueries({ queryKey: ['outbox'] }),
      ])
    },
  })
}

export function useOutboxCount() {
  return useQuery<number>({
    queryKey: queryKeys.outbox,
    queryFn: async () => {
      const database = await getDatabase()
      const rows = await database.driver.all<{ count: number }>(
        "SELECT count(*) AS count FROM outbox WHERE business_id = ? AND status IN ('pending', 'retry', 'in_flight')",
        [SESSION.businessId],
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
         WHERE business_id = ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [SESSION.businessId, limit],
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
        'SELECT status, count(*) AS count FROM outbox WHERE business_id = ? GROUP BY status',
        [SESSION.businessId],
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
