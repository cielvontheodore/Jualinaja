import type { OrderStatus, PaymentMethod, PaymentStatus, Role } from '@jualinaja/db/schema'
import {
  bigint,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/**
 * Skema Postgres server. Tipe mengikuti SQLite lokal: ID text (UUIDv7),
 * uang integer rupiah, timestamp epoch milliseconds, qty double precision.
 */

const epoch = (name: string) => bigint(name, { mode: 'number' })
const money = (name: string) => bigint(name, { mode: 'number' })

/* -------------------------------------------------------------------------- */
/* Better Auth (email + password owner). Tabel auth terpisah dari users domain. */
/* -------------------------------------------------------------------------- */

export const authUsers = pgTable(
  'auth_users',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('auth_users_email_idx').on(table.email)],
)

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('auth_sessions_token_idx').on(table.token),
    index('auth_sessions_user_idx').on(table.userId),
  ],
)

export const authAccounts = pgTable(
  'auth_accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('auth_accounts_user_idx').on(table.userId),
    uniqueIndex('auth_accounts_provider_account_idx').on(table.providerId, table.accountId),
  ],
)

export const authVerifications = pgTable(
  'auth_verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('auth_verifications_identifier_idx').on(table.identifier)],
)

export const businesses = pgTable('businesses', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('IDR'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  createdAt: epoch('created_at').notNull(),
  updatedAt: epoch('updated_at').notNull(),
  deletedAt: epoch('deleted_at'),
})

export const outlets = pgTable(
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
    receiptSettings: jsonb('receipt_settings').$type<Record<string, unknown>>(),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [uniqueIndex('outlets_business_code_idx').on(table.businessId, table.code)],
)

export const users = pgTable(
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
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)],
)

export const memberships = pgTable(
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
    outletScope: jsonb('outlet_scope').$type<'all' | string[]>().notNull(),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
  },
  (table) => [uniqueIndex('memberships_user_business_idx').on(table.userId, table.businessId)],
)

export const devices = pgTable(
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
    tokenHash: text('token_hash'),
    pairedAt: epoch('paired_at'),
    lastSeenAt: epoch('last_seen_at'),
    createdAt: epoch('created_at').notNull(),
    revokedAt: epoch('revoked_at'),
  },
  (table) => [
    index('devices_business_idx').on(table.businessId),
    uniqueIndex('devices_token_hash_idx').on(table.tokenHash),
  ],
)

/** Kode pairing sekali pakai yang dibuat owner untuk mendaftarkan device baru. */
export const devicePairings = pgTable(
  'device_pairings',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id')
      .notNull()
      .references(() => outlets.id),
    codeHash: text('code_hash').notNull(),
    name: text('name'),
    platform: text('platform').notNull().default('web'),
    createdBy: text('created_by')
      .notNull()
      .references(() => authUsers.id),
    status: text('status', { enum: ['pending', 'consumed', 'expired', 'revoked'] })
      .notNull()
      .default('pending'),
    expiresAt: epoch('expires_at').notNull(),
    createdAt: epoch('created_at').notNull(),
    consumedAt: epoch('consumed_at'),
    deviceId: text('device_id').references(() => devices.id),
  },
  (table) => [
    uniqueIndex('device_pairings_code_hash_idx').on(table.codeHash),
    index('device_pairings_business_idx').on(table.businessId, table.createdAt),
  ],
)

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    parentId: text('parent_id'),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [index('categories_business_idx').on(table.businessId, table.sortOrder)],
)

export const taxRates = pgTable(
  'tax_rates',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    name: text('name').notNull(),
    rateBps: integer('rate_bps').notNull().default(0),
    isInclusive: boolean('is_inclusive').notNull().default(true),
    isDefault: boolean('is_default').notNull().default(false),
    version: integer('version').notNull().default(1),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
  },
  (table) => [index('tax_rates_business_idx').on(table.businessId)],
)

export const products = pgTable(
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
    sellPrice: money('sell_price').notNull().default(0),
    costPrice: money('cost_price').notNull().default(0),
    trackStock: boolean('track_stock').notNull().default(true),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [
    uniqueIndex('products_business_sku_idx').on(table.businessId, table.sku),
    uniqueIndex('products_business_barcode_idx').on(table.businessId, table.barcode),
    index('products_business_category_idx').on(table.businessId, table.categoryId),
  ],
)

export const productVariants = pgTable(
  'product_variants',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sku: text('sku'),
    barcode: text('barcode'),
    sellPrice: money('sell_price').notNull(),
    costPrice: money('cost_price').notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [index('product_variants_product_idx').on(table.productId)],
)

export const productPriceTiers = pgTable(
  'product_price_tiers',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    minQty: integer('min_qty').notNull(),
    totalPrice: money('total_price').notNull(),
    label: text('label'),
    version: integer('version').notNull().default(1),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
    deletedAt: epoch('deleted_at'),
  },
  (table) => [index('product_price_tiers_product_idx').on(table.productId)],
)

export const shifts = pgTable(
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
    openedAt: epoch('opened_at').notNull(),
    openingFloat: money('opening_float').notNull().default(0),
    closedBy: text('closed_by').references(() => users.id),
    closedAt: epoch('closed_at'),
    countedCash: money('counted_cash'),
    expectedCash: money('expected_cash'),
    difference: money('difference'),
    status: text('status', { enum: ['open', 'closed'] })
      .notNull()
      .default('open'),
    note: text('note'),
    version: integer('version').notNull().default(1),
  },
  (table) => [index('shifts_outlet_status_idx').on(table.outletId, table.status)],
)

export const orders = pgTable(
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
    subtotal: money('subtotal').notNull().default(0),
    itemDiscountTotal: money('item_discount_total').notNull().default(0),
    orderDiscountTotal: money('order_discount_total').notNull().default(0),
    taxTotal: money('tax_total').notNull().default(0),
    serviceCharge: money('service_charge').notNull().default(0),
    rounding: money('rounding').notNull().default(0),
    total: money('total').notNull().default(0),
    paidTotal: money('paid_total').notNull().default(0),
    changeDue: money('change_due').notNull().default(0),
    note: text('note'),
    clientCreatedAt: epoch('client_created_at').notNull(),
    serverCreatedAt: epoch('server_created_at'),
    voidedAt: epoch('voided_at'),
    voidReason: text('void_reason'),
    needsReview: boolean('needs_review').notNull().default(false),
    needsReviewReason: text('needs_review_reason'),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    uniqueIndex('orders_business_number_idx').on(table.businessId, table.number),
    index('orders_outlet_created_idx').on(table.outletId, table.clientCreatedAt),
    index('orders_shift_idx').on(table.shiftId),
  ],
)

export const orderItems = pgTable(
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
    qty: doublePrecision('qty').notNull(),
    unitPrice: money('unit_price').notNull(),
    unitCost: money('unit_cost').notNull().default(0),
    discountAmount: money('discount_amount').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxAmount: money('tax_amount').notNull().default(0),
    taxInclusive: boolean('tax_inclusive').notNull().default(true),
    lineSubtotal: money('line_subtotal').notNull(),
    lineTotal: money('line_total').notNull(),
    note: text('note'),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
)

export const payments = pgTable(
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
    amount: money('amount').notNull(),
    tendered: money('tendered').notNull().default(0),
    change: money('change').notNull().default(0),
    status: text('status').$type<PaymentStatus>().notNull().default('pending'),
    verificationStatus: text('verification_status', {
      enum: ['unverified', 'verified', 'rejected'],
    })
      .notNull()
      .default('unverified'),
    paidAt: epoch('paid_at'),
    expiresAt: epoch('expires_at'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    idempotencyKey: text('idempotency_key'),
    createdAt: epoch('created_at').notNull(),
  },
  (table) => [
    index('payments_order_idx').on(table.orderId),
    uniqueIndex('payments_idempotency_idx').on(table.idempotencyKey),
  ],
)

export const refunds = pgTable(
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
    amount: money('amount').notNull(),
    reason: text('reason'),
    createdAt: epoch('created_at').notNull(),
  },
  (table) => [
    index('refunds_order_idx').on(table.orderId),
    index('refunds_shift_idx').on(table.shiftId),
  ],
)

export const refundItems = pgTable(
  'refund_items',
  {
    id: text('id').primaryKey(),
    refundId: text('refund_id')
      .notNull()
      .references(() => refunds.id, { onDelete: 'cascade' }),
    orderItemId: text('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    qty: doublePrecision('qty').notNull(),
    amount: money('amount').notNull(),
  },
  (table) => [index('refund_items_refund_idx').on(table.refundId)],
)

export const cashMovements = pgTable(
  'cash_movements',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id')
      .notNull()
      .references(() => shifts.id),
    type: text('type', { enum: ['in', 'out', 'drop', 'pickup'] }).notNull(),
    amount: money('amount').notNull(),
    reason: text('reason').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: epoch('created_at').notNull(),
  },
  (table) => [index('cash_movements_shift_idx').on(table.shiftId)],
)

export const stockMovements = pgTable(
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
    qtyDelta: doublePrecision('qty_delta').notNull(),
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
    unitCost: money('unit_cost').notNull().default(0),
    note: text('note'),
    createdBy: text('created_by').references(() => users.id),
    createdAt: epoch('created_at').notNull(),
  },
  (table) => [
    index('stock_movements_outlet_product_idx').on(
      table.outletId,
      table.productId,
      table.createdAt,
    ),
  ],
)

export const stockLevels = pgTable(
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
    variantKey: text('variant_key').notNull().default(''),
    qty: doublePrecision('qty').notNull().default(0),
    updatedAt: epoch('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('stock_levels_unique_idx').on(table.outletId, table.productId, table.variantKey),
  ],
)

export const settings = pgTable(
  'settings',
  {
    scope: text('scope', { enum: ['business', 'outlet', 'device'] }).notNull(),
    scopeId: text('scope_id').notNull(),
    key: text('key').notNull(),
    value: jsonb('value').$type<unknown>().notNull(),
    updatedAt: epoch('updated_at').notNull(),
  },
  (table) => [uniqueIndex('settings_scope_key_idx').on(table.scope, table.scopeId, table.key)],
)

/**
 * Urutan perubahan yang dipakai client untuk pull. `seq` monotonic per database.
 */
export const changeLog = pgTable(
  'change_log',
  {
    seq: bigserial('seq', { mode: 'number' }).primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    outletId: text('outlet_id'),
    entity: text('entity').notNull(),
    rowId: text('row_id').notNull(),
    op: text('op', { enum: ['insert', 'update', 'delete'] }).notNull(),
    version: integer('version'),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    deviceId: text('device_id'),
    createdAt: epoch('created_at').notNull(),
  },
  (table) => [
    index('change_log_business_seq_idx').on(table.businessId, table.seq),
    index('change_log_entity_row_idx').on(table.entity, table.rowId),
  ],
)

/** Idempotency catatan mutasi yang sudah diproses. */
export const mutationLog = pgTable(
  'mutation_log',
  {
    mutationId: text('mutation_id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id),
    deviceId: text('device_id')
      .notNull()
      .references(() => devices.id),
    type: text('type').notNull(),
    status: text('status', { enum: ['applied', 'duplicate', 'failed'] }).notNull(),
    response: jsonb('response').$type<Record<string, unknown>>(),
    createdAt: epoch('created_at').notNull(),
    updatedAt: epoch('updated_at').notNull(),
  },
  (table) => [index('mutation_log_business_idx').on(table.businessId, table.createdAt)],
)
