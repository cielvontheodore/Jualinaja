import { allocate, assertRupiah, percentOf, roundHalfUp, roundToNearest } from './money.ts'

export type Discount =
  | { readonly kind: 'amount'; readonly amount: number }
  | { readonly kind: 'percent'; readonly bps: number }

export interface TaxRate {
  readonly bps: number
  readonly inclusive: boolean
}

export interface PriceTier {
  readonly minQty: number
  readonly totalPrice: number
}

export interface CartLineInput {
  readonly id: string
  readonly unitPrice: number
  readonly qty: number
  readonly discount?: Discount
  readonly tax?: TaxRate
  readonly priceTiers?: readonly PriceTier[]
}

export interface OrderPricingInput {
  readonly lines: readonly CartLineInput[]
  readonly orderDiscount?: Discount
  readonly serviceChargeBps?: number
  readonly serviceChargeTaxable?: boolean
  readonly roundingTo?: number
}

export interface PricedLine {
  readonly id: string
  readonly unitPrice: number
  readonly qty: number
  readonly lineGross: number
  readonly tierDiscount: number
  readonly lineDiscount: number
  readonly lineNet: number
  readonly orderDiscountShare: number
  readonly serviceChargeShare: number
  readonly taxableBase: number
  readonly taxAmount: number
  readonly taxInclusive: boolean
  readonly lineTotal: number
}

export interface OrderPricing {
  readonly lines: readonly PricedLine[]
  readonly grossSubtotal: number
  readonly itemDiscountTotal: number
  readonly netSubtotal: number
  readonly orderDiscountTotal: number
  readonly serviceCharge: number
  readonly taxTotal: number
  readonly taxExclusiveTotal: number
  readonly taxInclusiveTotal: number
  readonly rounding: number
  readonly total: number
}

function assertBps(bps: number, label: string): void {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new Error(`${label} must be an integer between 0 and 10000, got ${bps}`)
  }
}

function assertQty(qty: number): void {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error(`qty must be a positive finite number, got ${qty}`)
  }
}

function discountFor(discount: Discount | undefined, base: number, label: string): number {
  if (!discount) return 0
  if (discount.kind === 'amount') {
    assertRupiah(discount.amount, `${label} amount`)
    return Math.min(discount.amount, base)
  }
  assertBps(discount.bps, `${label} bps`)
  return Math.min(percentOf(base, discount.bps), base)
}

/** Diskon otomatis dari harga bertingkat; memakai kombinasi bundle termurah. */
function tierDiscountFor(
  unitPrice: number,
  qty: number,
  tiers: readonly PriceTier[] | undefined,
): number {
  if (!tiers || tiers.length === 0 || !Number.isInteger(qty) || qty <= 0) return 0
  const usable = tiers.filter(
    (tier) =>
      Number.isInteger(tier.minQty) &&
      tier.minQty >= 2 &&
      Number.isSafeInteger(tier.totalPrice) &&
      tier.totalPrice >= 0 &&
      tier.totalPrice < tier.minQty * unitPrice,
  )
  if (usable.length === 0) return 0

  const units = Math.floor(qty)
  const cost = new Array<number>(units + 1).fill(Number.POSITIVE_INFINITY)
  cost[0] = 0
  for (let index = 1; index <= units; index += 1) {
    cost[index] = (cost[index - 1] ?? 0) + unitPrice
    for (const tier of usable) {
      if (tier.minQty > index) continue
      const previous = cost[index - tier.minQty] ?? Number.POSITIVE_INFINITY
      cost[index] = Math.min(cost[index] ?? Number.POSITIVE_INFINITY, previous + tier.totalPrice)
    }
  }

  return Math.max(0, units * unitPrice - (cost[units] ?? units * unitPrice))
}

/**
 * Hitung order sesuai urutan di docs/functionalities.md §2.2.
 * Semua nilai kembali adalah integer rupiah.
 */
export function priceOrder(input: OrderPricingInput): OrderPricing {
  const roundingTo = input.roundingTo ?? 0
  const serviceChargeBps = input.serviceChargeBps ?? 0
  const serviceChargeTaxable = input.serviceChargeTaxable ?? false
  assertBps(serviceChargeBps, 'serviceChargeBps')

  const lines = input.lines.map((line) => {
    assertRupiah(line.unitPrice, `unitPrice for ${line.id}`)
    assertQty(line.qty)

    const lineGross = roundHalfUp(line.unitPrice * line.qty)
    const tierDiscount = tierDiscountFor(line.unitPrice, line.qty, line.priceTiers)
    const manualDiscount = discountFor(
      line.discount,
      lineGross - tierDiscount,
      `discount for ${line.id}`,
    )
    const lineDiscount = tierDiscount + manualDiscount
    const lineNet = lineGross - lineDiscount

    return {
      id: line.id,
      unitPrice: line.unitPrice,
      qty: line.qty,
      lineGross,
      tierDiscount,
      lineDiscount,
      lineNet,
      tax: line.tax,
    }
  })

  const grossSubtotal = lines.reduce((sum, line) => sum + line.lineGross, 0)
  const itemDiscountTotal = lines.reduce((sum, line) => sum + line.lineDiscount, 0)
  const netSubtotal = lines.reduce((sum, line) => sum + line.lineNet, 0)

  const orderDiscountTotal = discountFor(input.orderDiscount, netSubtotal, 'orderDiscount')
  const orderDiscountShares = allocate(
    orderDiscountTotal,
    lines.map((line) => line.lineNet),
  )

  const serviceCharge = percentOf(netSubtotal - orderDiscountTotal, serviceChargeBps)
  const taxableBases = lines.map((line, index) => line.lineNet - (orderDiscountShares[index] ?? 0))
  const serviceChargeShares = serviceChargeTaxable
    ? allocate(serviceCharge, taxableBases)
    : lines.map(() => 0)

  let taxTotal = 0
  let taxExclusiveTotal = 0
  let taxInclusiveTotal = 0

  const pricedLines: PricedLine[] = lines.map((line, index) => {
    const taxableBase = taxableBases[index] ?? 0
    const serviceChargeShare = serviceChargeShares[index] ?? 0
    const taxBase = taxableBase + serviceChargeShare
    const tax = line.tax

    let taxAmount = 0
    if (tax) {
      assertBps(tax.bps, `tax bps for ${line.id}`)
      taxAmount = tax.inclusive
        ? roundHalfUp((taxBase * tax.bps) / (10_000 + tax.bps))
        : percentOf(taxBase, tax.bps)
    }

    const taxInclusive = tax?.inclusive ?? false
    taxTotal += taxAmount
    if (taxInclusive) taxInclusiveTotal += taxAmount
    else taxExclusiveTotal += taxAmount

    return {
      id: line.id,
      unitPrice: line.unitPrice,
      qty: line.qty,
      lineGross: line.lineGross,
      tierDiscount: line.tierDiscount,
      lineDiscount: line.lineDiscount,
      lineNet: line.lineNet,
      orderDiscountShare: orderDiscountShares[index] ?? 0,
      serviceChargeShare,
      taxableBase,
      taxAmount,
      taxInclusive,
      lineTotal: taxableBase + (taxInclusive ? 0 : taxAmount),
    }
  })

  const totalBeforeRounding = netSubtotal - orderDiscountTotal + serviceCharge + taxExclusiveTotal
  const total = roundToNearest(totalBeforeRounding, roundingTo)
  const rounding = total - totalBeforeRounding

  return {
    lines: pricedLines,
    grossSubtotal,
    itemDiscountTotal,
    netSubtotal,
    orderDiscountTotal,
    serviceCharge,
    taxTotal,
    taxExclusiveTotal,
    taxInclusiveTotal,
    rounding,
    total,
  }
}
