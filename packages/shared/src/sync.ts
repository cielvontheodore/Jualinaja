import { z } from 'zod'

const rupiahSchema = z.number().int().nonnegative()
const qtySchema = z.number().positive().multipleOf(0.001)
const paymentMethodSchema = z.enum(['cash', 'qris', 'card', 'transfer', 'ewallet', 'other'])

const timestampSchema = z.number().int().nonnegative()
const idSchema = z.string().min(1).max(80)
const nullableId = z.string().min(1).max(80).nullable()
const nullableText = z.string().max(2_000).nullable()

export const syncCommandTypeSchema = z.enum([
  'sale.create',
  'sale.void',
  'sale.refund',
  'payment.verify',
  'catalog.upsert',
  'catalog.delete',
  'outlet.update',
  'tax.update',
  'stock.adjust',
  'shift.open',
  'shift.close',
  'shift.cash_movement',
])

export const syncCommandSchema = z.object({
  id: idSchema,
  type: syncCommandTypeSchema,
  businessId: idSchema,
  deviceId: idSchema,
  occurredAt: timestampSchema,
  payload: z.unknown(),
})

export type SyncCommandEnvelope = z.infer<typeof syncCommandSchema>

const orderStatusSchema = z.enum([
  'draft',
  'held',
  'awaiting_payment',
  'paid',
  'completed',
  'voided',
])

const paymentStatusSchema = z.enum(['pending', 'paid', 'failed', 'expired', 'refunded'])
const verificationStatusSchema = z.enum(['unverified', 'verified', 'rejected'])

export const saleItemPayloadSchema = z.object({
  id: idSchema,
  productId: z.string().min(1),
  variantId: nullableId,
  nameSnapshot: z.string().min(1).max(300),
  skuSnapshot: z.string().max(120).nullable(),
  qty: qtySchema,
  unitPrice: rupiahSchema,
  unitCost: rupiahSchema,
  discountAmount: rupiahSchema,
  taxRateBps: z.number().int().min(0).max(10_000),
  taxAmount: rupiahSchema,
  taxInclusive: z.boolean(),
  lineSubtotal: rupiahSchema,
  lineTotal: rupiahSchema,
  note: nullableText,
})

export const salePaymentPayloadSchema = z.object({
  id: idSchema,
  method: paymentMethodSchema,
  provider: z.string().min(1).max(80),
  providerRef: z.string().max(300).nullable(),
  amount: rupiahSchema,
  tendered: rupiahSchema,
  change: rupiahSchema,
  status: paymentStatusSchema,
  verificationStatus: verificationStatusSchema,
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  createdAt: timestampSchema,
})

export const saleCreatePayloadSchema = z.object({
  order: z.object({
    id: idSchema,
    businessId: idSchema,
    outletId: idSchema,
    deviceId: idSchema,
    shiftId: nullableId,
    cashierId: idSchema,
    cashierName: z.string().min(1).max(120).nullable().optional(),
    number: z.string().min(1).max(80),
    status: orderStatusSchema,
    subtotal: rupiahSchema,
    itemDiscountTotal: rupiahSchema,
    orderDiscountTotal: rupiahSchema,
    taxTotal: rupiahSchema,
    serviceCharge: rupiahSchema,
    rounding: rupiahSchema,
    total: rupiahSchema,
    paidTotal: rupiahSchema,
    changeDue: rupiahSchema,
    note: nullableText,
    clientCreatedAt: timestampSchema,
    version: z.number().int().positive(),
  }),
  items: z.array(saleItemPayloadSchema).min(1).max(200),
  payments: z.array(salePaymentPayloadSchema).min(1).max(20),
})

export const saleVoidPayloadSchema = z.object({
  orderId: idSchema,
  number: z.string().min(1).max(80),
  reason: nullableText,
  voidedBy: idSchema,
  voidedAt: timestampSchema,
  items: z
    .array(
      z.object({
        orderItemId: idSchema,
        productId: z.string().min(1),
        variantId: nullableId,
        qty: qtySchema,
      }),
    )
    .min(1),
})

export const saleRefundPayloadSchema = z.object({
  refund: z.object({
    id: idSchema,
    businessId: idSchema,
    outletId: idSchema,
    orderId: idSchema,
    shiftId: idSchema,
    deviceId: idSchema,
    userId: idSchema,
    method: paymentMethodSchema,
    amount: rupiahSchema,
    reason: nullableText,
    createdAt: timestampSchema,
  }),
  items: z
    .array(
      z.object({
        id: idSchema,
        orderItemId: idSchema,
        qty: qtySchema,
        amount: rupiahSchema,
      }),
    )
    .min(1),
})

export const productVariantPayloadSchema = z.object({
  id: idSchema,
  productId: idSchema,
  name: z.string().min(1).max(200),
  sku: z.string().max(120).nullable(),
  barcode: z.string().max(120).nullable(),
  sellPrice: rupiahSchema,
  costPrice: rupiahSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
})

export const priceTierPayloadSchema = z.object({
  id: idSchema,
  productId: idSchema,
  minQty: z.number().int().min(2),
  totalPrice: rupiahSchema,
  label: z.string().max(80).nullable(),
  version: z.number().int().positive(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
})

export const productPayloadSchema = z.object({
  id: idSchema,
  businessId: idSchema,
  categoryId: nullableId,
  taxRateId: nullableId.optional(),
  name: z.string().min(1).max(300),
  sku: z.string().max(120).nullable(),
  barcode: z.string().max(120).nullable(),
  unit: z.string().min(1).max(40),
  description: z.string().max(2_000).nullable(),
  sellPrice: rupiahSchema,
  costPrice: rupiahSchema,
  trackStock: z.boolean(),
  lowStockThreshold: z.number().int().nonnegative().optional(),
  isActive: z.boolean(),
  version: z.number().int().positive(),
  updatedAt: timestampSchema,
  priceTiers: z.array(priceTierPayloadSchema).optional(),
})

export const catalogUpsertPayloadSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  product: productPayloadSchema,
  variants: z.array(productVariantPayloadSchema).optional(),
})

export const catalogDeletePayloadSchema = z.object({
  productId: idSchema,
  baseVersion: z.number().int().nonnegative(),
  deletedAt: timestampSchema,
  deletedBy: idSchema,
})

export const outletPayloadSchema = z.object({
  id: idSchema,
  businessId: idSchema,
  code: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  address: nullableText,
  phone: z.string().max(40).nullable(),
  taxMode: z.enum(['inclusive', 'exclusive']),
  serviceChargeBps: z.number().int().min(0).max(10_000),
  roundingTo: z.number().int().min(0).max(100_000),
  receiptSettings: z.record(z.string(), z.unknown()).nullable(),
  version: z.number().int().positive(),
  updatedAt: timestampSchema,
})

export const outletUpdatePayloadSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  outlet: outletPayloadSchema,
})

export const outletChangeSchema = z.object({
  outlet: outletPayloadSchema,
})

export const taxRatePayloadSchema = z.object({
  id: idSchema,
  businessId: idSchema,
  name: z.string().min(1).max(80),
  rateBps: z.number().int().min(0).max(10_000),
  isInclusive: z.boolean(),
  isDefault: z.boolean(),
  version: z.number().int().positive(),
  updatedAt: timestampSchema,
})

export const taxUpdatePayloadSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  taxRate: taxRatePayloadSchema,
})

export const taxChangeSchema = z.object({
  taxRate: taxRatePayloadSchema,
})

export const stockMovementTypeSchema = z.enum([
  'sale',
  'refund',
  'adjustment',
  'opname',
  'purchase_receive',
  'transfer_in',
  'transfer_out',
  'waste',
])

export const stockMovementChangeSchema = z.object({
  id: idSchema,
  outletId: idSchema,
  productId: idSchema,
  variantId: nullableId,
  qtyDelta: z.number(),
  type: stockMovementTypeSchema,
  referenceId: nullableId.optional(),
  note: nullableText.optional(),
  createdAt: timestampSchema,
})

export const serverOrderSchema = z.object({
  id: idSchema,
  businessId: idSchema,
  outletId: idSchema,
  deviceId: idSchema,
  shiftId: nullableId,
  customerId: nullableId.optional(),
  cashierId: idSchema,
  cashierName: z.string().min(1).max(120).nullable().optional(),
  number: z.string().min(1).max(80),
  status: orderStatusSchema,
  subtotal: rupiahSchema,
  itemDiscountTotal: rupiahSchema,
  orderDiscountTotal: rupiahSchema,
  taxTotal: rupiahSchema,
  serviceCharge: rupiahSchema,
  rounding: rupiahSchema,
  total: rupiahSchema,
  paidTotal: rupiahSchema,
  changeDue: rupiahSchema,
  note: nullableText,
  clientCreatedAt: timestampSchema,
  serverCreatedAt: timestampSchema.nullable().optional(),
  voidedAt: timestampSchema.nullable().optional(),
  voidReason: nullableText.optional(),
  needsReview: z.boolean().optional(),
  needsReviewReason: nullableText.optional(),
  version: z.number().int().positive(),
})

export const orderChangeSchema = z.object({
  order: serverOrderSchema,
  items: z.array(saleItemPayloadSchema).optional(),
  payments: z.array(salePaymentPayloadSchema).optional(),
  stockMovements: z.array(stockMovementChangeSchema).optional(),
})

export const refundChangeSchema = z.object({
  refund: saleRefundPayloadSchema.shape.refund,
  items: saleRefundPayloadSchema.shape.items,
  stockMovements: z.array(stockMovementChangeSchema).optional(),
})

export const shiftChangeSchema = z
  .object({
    shiftId: idSchema,
    outletId: idSchema.optional(),
    deviceId: idSchema.optional(),
    openedBy: idSchema.optional(),
    openingFloat: rupiahSchema.optional(),
    openedAt: timestampSchema.optional(),
    note: nullableText.optional(),
    status: z.enum(['open', 'closed']),
    closedBy: idSchema.nullable().optional(),
    closedAt: timestampSchema.nullable().optional(),
    expectedCash: rupiahSchema.nullable().optional(),
    countedCash: rupiahSchema.nullable().optional(),
    difference: z.number().int().nullable().optional(),
    version: z.number().int().positive(),
  })
  .passthrough()

export const stockAdjustPayloadSchema = z.object({
  stockMovementId: idSchema,
  productId: idSchema,
  variantId: nullableId,
  outletId: idSchema,
  qtyDelta: z.number(),
  type: stockMovementTypeSchema,
  referenceId: idSchema.nullable(),
  note: nullableText,
  adjustedAt: timestampSchema,
  adjustedBy: idSchema,
})

export const shiftOpenPayloadSchema = z.object({
  shiftId: idSchema,
  outletId: idSchema,
  deviceId: idSchema,
  openedBy: idSchema,
  openingFloat: rupiahSchema,
  openedAt: timestampSchema,
  note: nullableText.optional(),
})

export const shiftClosePayloadSchema = z.object({
  shiftId: idSchema,
  closedBy: idSchema,
  closedAt: timestampSchema,
  expectedCash: rupiahSchema,
  countedCash: rupiahSchema,
  difference: z.number().int(),
})

export const cashMovementPayloadSchema = z.object({
  cashMovementId: idSchema,
  shiftId: idSchema,
  type: z.enum(['in', 'out', 'drop', 'pickup']),
  amount: rupiahSchema,
  reason: z.string().min(1).max(300),
  createdBy: idSchema,
  createdAt: timestampSchema,
})

export const cashMovementChangeSchema = cashMovementPayloadSchema

export const syncPayloadSchemas = {
  'sale.create': saleCreatePayloadSchema,
  'sale.void': saleVoidPayloadSchema,
  'sale.refund': saleRefundPayloadSchema,
  'catalog.upsert': catalogUpsertPayloadSchema,
  'catalog.delete': catalogDeletePayloadSchema,
  'outlet.update': outletUpdatePayloadSchema,
  'tax.update': taxUpdatePayloadSchema,
  'stock.adjust': stockAdjustPayloadSchema,
  'shift.open': shiftOpenPayloadSchema,
  'shift.close': shiftClosePayloadSchema,
  'shift.cash_movement': cashMovementPayloadSchema,
} as const

export type ProductPayload = z.infer<typeof productPayloadSchema>
export type ProductVariantPayload = z.infer<typeof productVariantPayloadSchema>
export type PriceTierPayload = z.infer<typeof priceTierPayloadSchema>
export type SaleCreatePayload = z.infer<typeof saleCreatePayloadSchema>
export type SaleVoidPayload = z.infer<typeof saleVoidPayloadSchema>
export type SaleRefundPayload = z.infer<typeof saleRefundPayloadSchema>
export type CatalogUpsertPayload = z.infer<typeof catalogUpsertPayloadSchema>
export type CatalogDeletePayload = z.infer<typeof catalogDeletePayloadSchema>
export type OutletUpdatePayload = z.infer<typeof outletUpdatePayloadSchema>
export type TaxUpdatePayload = z.infer<typeof taxUpdatePayloadSchema>
export type TaxRatePayload = z.infer<typeof taxRatePayloadSchema>
export type StockAdjustPayload = z.infer<typeof stockAdjustPayloadSchema>
export type ShiftOpenPayload = z.infer<typeof shiftOpenPayloadSchema>
export type ShiftClosePayload = z.infer<typeof shiftClosePayloadSchema>
export type CashMovementPayload = z.infer<typeof cashMovementPayloadSchema>
