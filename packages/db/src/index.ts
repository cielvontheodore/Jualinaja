export type { DbContext, OpenDatabaseOptions } from './database.ts'
export { Database, openDatabase } from './database.ts'
export type { SqliteDriver, SqlValue } from './driver.ts'
export type { DbEvent, DbEventListener } from './events.ts'
export { EventBus } from './events.ts'
export { migrate } from './migrate.ts'
export type { Migration } from './migrations.generated.ts'
export { migrations } from './migrations.generated.ts'
export type { Orm } from './orm.ts'
export { createOrm } from './orm.ts'
export type { AuditInput, AuditRow } from './repositories/audit.ts'
export { listAuditForEntity, listAuditLogs, writeAudit } from './repositories/audit.ts'
export type { BackupFile } from './repositories/backup.ts'
export { exportBackup, importBackup } from './repositories/backup.ts'
export type {
  CatalogCategory,
  CatalogProduct,
  CatalogVariant,
  ListProductsInput,
} from './repositories/catalog.ts'
export { listCategories, listProducts } from './repositories/catalog.ts'
export type {
  InventoryValue,
  StockCountChange,
  StockCountItem,
  StockMovementRow,
} from './repositories/inventory.ts'
export {
  getInventoryValue,
  listStockCountSheet,
  listStockMovements,
  listStockVariants,
  recordStockCounts,
} from './repositories/inventory.ts'
export type {
  CreateSaleInput,
  CreateSaleResult,
  NextOrderNumberInput,
  OrderDetail,
  OrderDetailItem,
  OrderDetailPayment,
  OrderDetailRefund,
  RecentOrder,
  SaleItemInput,
  SalePaymentInput,
  VoidSaleInput,
  VoidSaleResult,
} from './repositories/orders.ts'
export {
  createSale,
  getOrderDetail,
  listRecentOrders,
  nextOrderNumber,
  voidSale,
} from './repositories/orders.ts'
export type { OutboxSyncRow } from './repositories/outbox.ts'
export {
  getSyncCursor,
  listOutboxForSync,
  markOutboxStatus,
  setSyncCursor,
} from './repositories/outbox.ts'
export type {
  ArchiveProductInput,
  CreateProductInput,
  ProductWriteResult,
  UpdateProductInput,
} from './repositories/products.ts'
export {
  archiveProduct,
  createProduct,
  isBarcodeTaken,
  updateProduct,
} from './repositories/products.ts'
export type {
  RefundItemInput,
  RefundLineResult,
  RefundSaleInput,
  RefundSaleResult,
} from './repositories/refunds.ts'
export { refundSale } from './repositories/refunds.ts'
export type {
  CashierReportRow,
  CategoryReportRow,
  PaymentBreakdownRow,
  ReportRange,
  SalesSummary,
  ShiftReportRow,
  TopProductRow,
} from './repositories/reports.ts'
export {
  getPaymentBreakdown,
  getSalesByCashier,
  getSalesByCategory,
  getSalesByShift,
  getSalesSummary,
  getTopProducts,
} from './repositories/reports.ts'
export type { SettingScope } from './repositories/settings.ts'
export { deleteSetting, getSetting, listSettings, setSetting } from './repositories/settings.ts'
export type {
  ActiveShift,
  CashMovementInput,
  CloseShiftInput,
  OpenShiftInput,
  ShiftCashSummary,
  ShiftCloseSummary,
} from './repositories/shifts.ts'
export {
  addCashMovement,
  closeShift,
  getActiveShift,
  getShiftSummary,
  openShift,
} from './repositories/shifts.ts'
export type {
  OutletSettings,
  TaxRateSettings,
  UpdateOutletInput,
  UpdateOutletResult,
  UpdateTaxRateInput,
} from './repositories/store.ts'
export {
  getDefaultTaxRate,
  getOutlet,
  updateDefaultTaxRate,
  updateOutlet,
} from './repositories/store.ts'
export type { BootstrapPayload, StoredConflict, SyncChangeInput } from './repositories/sync.ts'
export {
  applyBootstrap,
  applySyncChange,
  clearSyncConflicts,
  deleteSyncConflict,
  findLocalProduct,
  getSyncConflict,
  listSyncConflicts,
  storeSyncConflict,
} from './repositories/sync.ts'
export type {
  CreateLocalUserInput,
  LocalRole,
  LocalUser,
} from './repositories/users.ts'
export {
  countOwners,
  createLocalUser,
  deactivateLocalUser,
  getLocalUserPin,
  listLocalUsers,
  updateLocalUserPin,
} from './repositories/users.ts'
export type { SeedOptions, SeedResult } from './seed.ts'
export {
  CATEGORIES as SEED_CATEGORIES,
  CATEGORY_IDS as SEED_CATEGORY_IDS,
  DEMO_BUSINESS_ID,
  DEMO_DEVICE_ID,
  DEMO_OUTLET_ID,
  DEMO_TAX_RATE_ID,
  DEMO_USER_ID,
  PRODUCTS as SEED_PRODUCTS,
  productId as seedProductId,
  type SeedProduct,
  type SeedVariant,
  seedDemoData,
  variantId as seedVariantId,
} from './seed.ts'
