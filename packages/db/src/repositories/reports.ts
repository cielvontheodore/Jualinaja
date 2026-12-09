import { and, desc, eq, gte, inArray, lte, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../database.ts'
import {
  categories,
  orderItems,
  orders,
  payments,
  products,
  refunds,
  shifts,
  users,
} from '../schema.ts'

export interface ReportRange {
  readonly outletId: string
  readonly from: number
  readonly to: number
  readonly cashierId?: string
}

const REVENUE_STATUSES = ['completed', 'paid'] as const

function orderConditions(range: ReportRange): SQL[] {
  const conditions: SQL[] = [
    eq(orders.outletId, range.outletId),
    inArray(orders.status, [...REVENUE_STATUSES]),
    gte(orders.clientCreatedAt, range.from),
    lte(orders.clientCreatedAt, range.to),
  ]
  if (range.cashierId) conditions.push(eq(orders.cashierId, range.cashierId))
  return conditions
}

export interface SalesSummary {
  readonly transactions: number
  readonly grossSales: number
  readonly itemDiscount: number
  readonly orderDiscount: number
  readonly tax: number
  readonly serviceCharge: number
  readonly rounding: number
  readonly netSales: number
  readonly itemsSold: number
  readonly cogs: number
  readonly grossProfit: number
  readonly voidedOrders: number
  readonly refundCount: number
  readonly refundAmount: number
}

export async function getSalesSummary(
  database: Database,
  range: ReportRange,
): Promise<SalesSummary> {
  const [orderRow] = await database.orm
    .select({
      transactions: sql<number>`count(*)`,
      grossSales: sql<number>`coalesce(sum(${orders.subtotal}), 0)`,
      itemDiscount: sql<number>`coalesce(sum(${orders.itemDiscountTotal}), 0)`,
      orderDiscount: sql<number>`coalesce(sum(${orders.orderDiscountTotal}), 0)`,
      tax: sql<number>`coalesce(sum(${orders.taxTotal}), 0)`,
      serviceCharge: sql<number>`coalesce(sum(${orders.serviceCharge}), 0)`,
      rounding: sql<number>`coalesce(sum(${orders.rounding}), 0)`,
      netSales: sql<number>`coalesce(sum(${orders.total}), 0)`,
    })
    .from(orders)
    .where(and(...orderConditions(range)))

  const [itemRow] = await database.orm
    .select({
      itemsSold: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
      cogs: sql<number>`coalesce(sum(${orderItems.unitCost} * ${orderItems.qty}), 0)`,
      lineRevenue: sql<number>`coalesce(sum(${orderItems.lineTotal}), 0)`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(...orderConditions(range)))

  const [voidRow] = await database.orm
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(
      and(
        eq(orders.outletId, range.outletId),
        eq(orders.status, 'voided'),
        gte(orders.voidedAt, range.from),
        lte(orders.voidedAt, range.to),
      ),
    )

  const [refundRow] = await database.orm
    .select({
      count: sql<number>`count(*)`,
      amount: sql<number>`coalesce(sum(${refunds.amount}), 0)`,
    })
    .from(refunds)
    .where(
      and(
        eq(refunds.outletId, range.outletId),
        gte(refunds.createdAt, range.from),
        lte(refunds.createdAt, range.to),
      ),
    )

  const cogs = itemRow?.cogs ?? 0
  const lineRevenue = itemRow?.lineRevenue ?? 0

  return {
    transactions: orderRow?.transactions ?? 0,
    grossSales: orderRow?.grossSales ?? 0,
    itemDiscount: orderRow?.itemDiscount ?? 0,
    orderDiscount: orderRow?.orderDiscount ?? 0,
    tax: orderRow?.tax ?? 0,
    serviceCharge: orderRow?.serviceCharge ?? 0,
    rounding: orderRow?.rounding ?? 0,
    netSales: orderRow?.netSales ?? 0,
    itemsSold: itemRow?.itemsSold ?? 0,
    cogs,
    grossProfit: lineRevenue - cogs,
    voidedOrders: voidRow?.count ?? 0,
    refundCount: refundRow?.count ?? 0,
    refundAmount: refundRow?.amount ?? 0,
  }
}

export interface PaymentBreakdownRow {
  readonly method: string
  readonly count: number
  readonly amount: number
}

export async function getPaymentBreakdown(
  database: Database,
  range: ReportRange,
): Promise<PaymentBreakdownRow[]> {
  return database.orm
    .select({
      method: payments.method,
      count: sql<number>`count(*)`,
      amount: sql<number>`coalesce(sum(${payments.amount}), 0)`,
    })
    .from(payments)
    .innerJoin(orders, eq(payments.orderId, orders.id))
    .where(and(...orderConditions(range)))
    .groupBy(payments.method)
    .orderBy(desc(sql`sum(${payments.amount})`))
}

export interface TopProductRow {
  readonly productId: string | null
  readonly name: string
  readonly qty: number
  readonly revenue: number
}

export async function getTopProducts(
  database: Database,
  range: ReportRange,
  limit = 10,
): Promise<TopProductRow[]> {
  return database.orm
    .select({
      productId: orderItems.productId,
      name: orderItems.nameSnapshot,
      qty: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
      revenue: sql<number>`coalesce(sum(${orderItems.lineTotal}), 0)`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(...orderConditions(range)))
    .groupBy(orderItems.productId, orderItems.nameSnapshot)
    .orderBy(desc(sql`sum(${orderItems.qty})`))
    .limit(limit)
}

export interface CashierReportRow {
  readonly cashierId: string
  readonly name: string
  readonly transactions: number
  readonly netSales: number
}

export async function getSalesByCashier(
  database: Database,
  range: ReportRange,
): Promise<CashierReportRow[]> {
  return database.orm
    .select({
      cashierId: orders.cashierId,
      name: users.name,
      transactions: sql<number>`count(*)`,
      netSales: sql<number>`coalesce(sum(${orders.total}), 0)`,
    })
    .from(orders)
    .innerJoin(users, eq(orders.cashierId, users.id))
    .where(and(...orderConditions(range)))
    .groupBy(orders.cashierId, users.name)
    .orderBy(desc(sql`sum(${orders.total})`))
}

export interface CategoryReportRow {
  readonly categoryId: string | null
  readonly name: string
  readonly qty: number
  readonly revenue: number
}

export async function getSalesByCategory(
  database: Database,
  range: ReportRange,
): Promise<CategoryReportRow[]> {
  return database.orm
    .select({
      categoryId: categories.id,
      name: sql<string>`coalesce(${categories.name}, 'Tanpa kategori')`,
      qty: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
      revenue: sql<number>`coalesce(sum(${orderItems.lineTotal}), 0)`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .leftJoin(products, eq(orderItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(...orderConditions(range)))
    .groupBy(categories.id, categories.name)
    .orderBy(desc(sql`sum(${orderItems.lineTotal})`))
}

export interface ShiftReportRow {
  readonly shiftId: string | null
  readonly openedAt: number | null
  readonly closedAt: number | null
  readonly transactions: number
  readonly netSales: number
}

export async function getSalesByShift(
  database: Database,
  range: ReportRange,
): Promise<ShiftReportRow[]> {
  return database.orm
    .select({
      shiftId: orders.shiftId,
      openedAt: shifts.openedAt,
      closedAt: shifts.closedAt,
      transactions: sql<number>`count(*)`,
      netSales: sql<number>`coalesce(sum(${orders.total}), 0)`,
    })
    .from(orders)
    .leftJoin(shifts, eq(orders.shiftId, shifts.id))
    .where(and(...orderConditions(range)))
    .groupBy(orders.shiftId, shifts.openedAt, shifts.closedAt)
    .orderBy(desc(sql`sum(${orders.total})`))
}
