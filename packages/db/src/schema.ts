import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

/**
 * Skema SQLite lokal. Semua uang adalah integer rupiah.
 * Timestamp disimpan sebagai epoch milliseconds (integer) agar portabel.
 * Kuantitas memakai real; domain membatasi maksimum 3 desimal.
 */

export type Role = 'owner' | 'admin' | 'cashier' | 'viewer'
export type OrderStatus = 'draft' | 'held' | 'awaiting_payment' | 'paid' | 'completed' | 'voided'
export type PaymentMethod = 'cash' | 'qris' | 'card' | 'transfer' | 'ewallet' | 'other'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded'
export type OutboxStatus = 'pending' | 'in_flight' | 'retry' | 'acked' | 'failed'

export const businesses = sqliteTable('businesses', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('IDR'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
})

export const outlets = sqliteTable(
  'outlets',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    code: text('code').notNull(),
    name: text('name').notNull(),
    address: text('address'),
    phone: text('phone'),
    taxMode: text('tax_mode', { enum: ['inclusive', 'exclusive'] })
      .notNull()
      .default('inclusive'),
    serviceChargeBps: integer('service_charge_bps').notNull().default(0),
    roundingTo: integer('rounding_to').notNull().default(100),
    receiptSettings: text('receipt_settings', { mode: 'json' }).$type<Record<string, unknown>>(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [uniqueIndex('outlets_business_code_idx').on(table.businessId, table.code)],
)

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email'),
    phone: text('phone'),
    passwordHash: text('password_hash'),
    pinHash: text('pin_hash'),
    status: text('status', { enum: ['active', 'disabled'] })
      .notNull()
      .default('active'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)],
)

export const memberships = sqliteTable(
  'memberships',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    role: text('role').$type<Role>().notNull(),
    outletScope: text('outlet_scope', { mode: 'json' }).$type<'all' | string[]>().notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('memberships_user_business_idx').on(table.userId, table.businessId)],
)

export const devices = sqliteTable(
  'devices',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    name: text('name').notNull(),
    platform: text('platform', { enum: ['web', 'tauri', 'capacitor'] }).notNull(),
    appVersion: text('app_version'),
    status: text('status', { enum: ['pending', 'active', 'revoked'] })
      .notNull()
      .default('pending'),
    lastSeenAt: integer('last_seen_at'),
    createdAt: integer('created_at').notNull(),
    revokedAt: integer('revoked_at'),
  },
  (table) => [index('devices_business_idx').on(table.businessId)],
)

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    parentId: text('parent_id'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [index('categories_business_idx').on(table.businessId, table.sortOrder)],
)

export const taxRates = sqliteTable(
  'tax_rates',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    name: text('name').notNull(),
    rateBps: integer('rate_bps').notNull().default(0),
    isInclusive: integer('is_inclusive', { mode: 'boolean' }).notNull().default(true),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('tax_rates_business_idx').on(table.businessId)],
)

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    categoryId: text('category_id').references(() => categories.id),
    taxRateId: text('tax_rate_id').references(() => taxRates.id),
    name: text('name').notNull(),
    sku: text('sku'),
    barcode: text('barcode'),
    unit: text('unit').notNull().default('pcs'),
    description: text('description'),
    imageKey: text('image_key'),
    sellPrice: integer('sell_price').notNull().default(0),
    costPrice: integer('cost_price').notNull().default(0),
    trackStock: integer('track_stock', { mode: 'boolean' }).notNull().default(true),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(0),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [
    uniqueIndex('products_business_sku_idx').on(table.businessId, table.sku),
    uniqueIndex('products_business_barcode_idx').on(table.businessId, table.barcode),
    index('products_business_category_idx').on(table.businessId, table.categoryId),
  ],
)

export const productVariants = sqliteTable(
  'product_variants',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sku: text('sku'),
    barcode: text('barcode'),
    sellPrice: integer('sell_price').notNull(),
    costPrice: integer('cost_price').notNull().default(0),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [index('product_variants_product_idx').on(table.productId)],
)

export const productPriceTiers = sqliteTable(
  'product_price_tiers',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    minQty: integer('min_qty').notNull(),
    totalPrice: integer('total_price').notNull(),
    label: text('label'),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [index('product_price_tiers_product_idx').on(table.productId)],
)

export const shifts = sqliteTable(
  'shifts',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    deviceId: text('device_id')
      .notNull()
      .references(() => devices.id),
    openedBy: text('opened_by')
      .notNull()
      .references(() => users.id),
    openedAt: integer('opened_at').notNull(),
    openingFloat: integer('opening_float').notNull().default(0),
    closedBy: text('closed_by').references(() => users.id),
    closedAt: integer('closed_at'),
    countedCash: integer('counted_cash'),
    expectedCash: integer('expected_cash'),
    difference: integer('difference'),
    status: text('status', { enum: ['open', 'closed'] })
      .notNull()
      .default('open'),
    note: text('note'),
    version: integer('version').notNull().default(1),
  },
  (table) => [index('shifts_outlet_status_idx').on(table.outletId, table.status)],
)

export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    deviceId: text('device_id')
      .notNull()
      .references(() => devices.id),
    shiftId: text('shift_id').references(() => shifts.id),
    cashierId: text('cashier_id')
      .notNull()
      .references(() => users.id),
    customerId: text('customer_id'),
    number: text('number').notNull(),
    status: text('status').$type<OrderStatus>().notNull().default('draft'),
    subtotal: integer('subtotal').notNull().default(0),
    itemDiscountTotal: integer('item_discount_total').notNull().default(0),
    orderDiscountTotal: integer('order_discount_total').notNull().default(0),
    taxTotal: integer('tax_total').notNull().default(0),
    serviceCharge: integer('service_charge').notNull().default(0),
    rounding: integer('rounding').notNull().default(0),
    total: integer('total').notNull().default(0),
    paidTotal: integer('paid_total').notNull().default(0),
    changeDue: integer('change_due').notNull().default(0),
    note: text('note'),
    clientCreatedAt: integer('client_created_at').notNull(),
    serverCreatedAt: integer('server_created_at'),
    voidedAt: integer('voided_at'),
    voidReason: text('void_reason'),
    needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
    needsReviewReason: text('needs_review_reason'),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    uniqueIndex('orders_business_number_idx').on(table.businessId, table.number),
    index('orders_outlet_created_idx').on(table.outletId, table.clientCreatedAt),
    index('orders_shift_idx').on(table.shiftId),
  ],
)

export const orderItems = sqliteTable(
  'order_items',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: text('product_id').references(() => products.id),
    variantId: text('variant_id').references(() => productVariants.id),
    nameSnapshot: text('name_snapshot').notNull(),
    skuSnapshot: text('sku_snapshot'),
    qty: real('qty').notNull(),
    unitPrice: integer('unit_price').notNull(),
    unitCost: integer('unit_cost').notNull().default(0),
    discountAmount: integer('discount_amount').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxAmount: integer('tax_amount').notNull().default(0),
    taxInclusive: integer('tax_inclusive', { mode: 'boolean' }).notNull().default(true),
    lineSubtotal: integer('line_subtotal').notNull(),
    lineTotal: integer('line_total').notNull(),
    note: text('note'),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
)

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    method: text('method').$type<PaymentMethod>().notNull(),
    provider: text('provider').notNull().default('manual'),
    providerRef: text('provider_ref'),
    amount: integer('amount').notNull(),
    tendered: integer('tendered').notNull().default(0),
    change: integer('change').notNull().default(0),
    status: text('status').$type<PaymentStatus>().notNull().default('pending'),
    verificationStatus: text('verification_status', {
      enum: ['unverified', 'verified', 'rejected'],
    })
      .notNull()
      .default('unverified'),
    paidAt: integer('paid_at'),
    expiresAt: integer('expires_at'),
    metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown>>(),
    idempotencyKey: text('idempotency_key'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('payments_order_idx').on(table.orderId),
    uniqueIndex('payments_idempotency_idx').on(table.idempotencyKey),
  ],
)

export const refunds = sqliteTable(
  'refunds',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    shiftId: text('shift_id')
      .notNull()
      .references(() => shifts.id),
    deviceId: text('device_id')
      .notNull()
      .references(() => devices.id),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    method: text('method').$type<PaymentMethod>().notNull(),
    amount: integer('amount').notNull(),
    reason: text('reason'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('refunds_order_idx').on(table.orderId),
    index('refunds_shift_idx').on(table.shiftId),
  ],
)

export const refundItems = sqliteTable(
  'refund_items',
  {
    id: text('id').primaryKey(),
    refundId: text('refund_id')
      .notNull()
      .references(() => refunds.id, { onDelete: 'cascade' }),
    orderItemId: text('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    qty: real('qty').notNull(),
    amount: integer('amount').notNull(),
  },
  (table) => [index('refund_items_refund_idx').on(table.refundId)],
)

export const cashMovements = sqliteTable(
  'cash_movements',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id')
      .notNull()
      .references(() => shifts.id),
    type: text('type', { enum: ['in', 'out', 'drop', 'pickup'] }).notNull(),
    amount: integer('amount').notNull(),
    reason: text('reason').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('cash_movements_shift_idx').on(table.shiftId)],
)

export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    variantId: text('variant_id').references(() => productVariants.id),
    qtyDelta: real('qty_delta').notNull(),
    type: text('type', {
      enum: [
        'sale',
        'refund',
        'adjustment',
        'opname',
        'purchase_receive',
        'transfer_in',
        'transfer_out',
        'waste',
      ],
    }).notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    unitCost: integer('unit_cost').notNull().default(0),
    note: text('note'),
    createdBy: text('created_by').references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('stock_movements_outlet_product_idx').on(
      table.outletId,
      table.productId,
      table.createdAt,
    ),
  ],
)

export const stockLevels = sqliteTable(
  'stock_levels',
  {
    id: text('id').primaryKey(),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    variantId: text('variant_id').references(() => productVariants.id),
    /** variantId atau string kosong; SQLite menganggap NULL unik, jadi pakai kunci eksplisit. */
    variantKey: text('variant_key').notNull().default(''),
    qty: real('qty').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('stock_levels_unique_idx').on(table.outletId, table.productId, table.variantKey),
  ],
)

export const outbox = sqliteTable(
  'outbox',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id'),
    mutationId: text('mutation_id').notNull(),
    type: text('type').notNull(),
    payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    status: text('status').$type<OutboxStatus>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextRetryAt: integer('next_retry_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('outbox_mutation_idx').on(table.mutationId),
    index('outbox_status_retry_idx').on(table.status, table.nextRetryAt),
  ],
)

export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  cursor: integer('cursor').notNull().default(0),
  lastSyncAt: integer('last_sync_at'),
})

/**
 * Konfigurasi lokal per bisnis/outlet/device. Nilai disimpan sebagai JSON.
 * Contoh: pengaturan printer per device, gambar QRIS per outlet.
 */
export const settings = sqliteTable(
  'settings',
  {
    scope: text('scope', { enum: ['business', 'outlet', 'device'] }).notNull(),
    scopeId: text('scope_id').notNull(),
    key: text('key').notNull(),
    value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('settings_scope_key_idx').on(table.scope, table.scopeId, table.key)],
)

/** Konflik yang tidak bisa diterapkan otomatis dari server; disimpan sampai user memutuskan. */
export const syncConflicts = sqliteTable('sync_conflicts', {
  id: text('id').primaryKey(),
  mutationId: text('mutation_id').notNull(),
  entity: text('entity').notNull(),
  rowId: text('row_id'),
  code: text('code').notNull(),
  message: text('message'),
  local: text('local', { mode: 'json' }).$type<unknown>(),
  remote: text('remote', { mode: 'json' }).$type<unknown>(),
  createdAt: integer('created_at').notNull(),
})

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id').notNull(),
    outletId: text('outlet_id'),
    userId: text('user_id'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    detail: text('detail', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('audit_logs_business_created_idx').on(table.businessId, table.createdAt)],
)
