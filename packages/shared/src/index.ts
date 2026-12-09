import { z } from 'zod'

export const CURRENCY = 'IDR' as const
export const DEFAULT_TIMEZONE = 'Asia/Jakarta' as const
export const DEFAULT_ROUNDING = 100 as const

export const rupiahSchema = z.number().int().nonnegative()
export const bpsSchema = z.number().int().min(0).max(10_000)
export const qtySchema = z.number().positive().multipleOf(0.001)

export const discountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('amount'), amount: rupiahSchema }),
  z.object({ kind: z.literal('percent'), bps: bpsSchema }),
])

export const taxRateSchema = z.object({
  bps: bpsSchema,
  inclusive: z.boolean(),
})

export const cartLineSchema = z.object({
  id: z.string().min(1),
  unitPrice: rupiahSchema,
  qty: qtySchema,
  discount: discountSchema.optional(),
  tax: taxRateSchema.optional(),
})

export const orderPricingInputSchema = z.object({
  lines: z.array(cartLineSchema),
  orderDiscount: discountSchema.optional(),
  serviceChargeBps: bpsSchema.optional(),
  serviceChargeTaxable: z.boolean().optional(),
  roundingTo: z.number().int().nonnegative().optional(),
})

export const paymentMethodSchema = z.enum(['cash', 'qris', 'card', 'transfer', 'ewallet', 'other'])

export const roleSchema = z.enum(['owner', 'admin', 'cashier', 'viewer'])

export * from './sync.ts'
