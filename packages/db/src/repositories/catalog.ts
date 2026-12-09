import { and, asc, eq, inArray, isNull, like, or, type SQL, sql } from 'drizzle-orm'
import type { Orm } from '../orm.ts'
import { categories, productPriceTiers, products, productVariants } from '../schema.ts'

export interface CatalogVariant {
  readonly id: string
  readonly name: string
  readonly sku: string | null
  readonly barcode: string | null
  readonly price: number
  readonly costPrice: number
  readonly stock: number
  readonly isDefault: boolean
}

export interface CatalogProduct {
  readonly id: string
  readonly name: string
  readonly sku: string | null
  readonly barcode: string | null
  readonly unit: string
  readonly price: number
  readonly costPrice: number
  readonly stock: number
  readonly trackStock: boolean
  readonly lowStockThreshold: number
  readonly taxRateId: string | null
  readonly taxBps: number
  readonly taxInclusive: boolean
  readonly description: string | null
  readonly categoryId: string | null
  readonly categoryName: string | null
  readonly version: number
  readonly variants: readonly CatalogVariant[]
  readonly priceTiers: readonly CatalogPriceTier[]
}

export interface CatalogPriceTier {
  readonly id: string
  readonly minQty: number
  readonly totalPrice: number
  readonly label: string | null
}

export interface CatalogCategory {
  readonly id: string
  readonly name: string
  readonly sortOrder: number
}

export interface ListProductsInput {
  readonly businessId: string
  readonly outletId: string
  readonly query?: string
  readonly categoryId?: string
}

export async function listProducts(orm: Orm, input: ListProductsInput): Promise<CatalogProduct[]> {
  const stock = sql<number>`coalesce((
    select sum(sl.qty)
    from stock_levels sl
    where sl.product_id = products.id
      and sl.outlet_id = ${input.outletId}
  ), 0)`

  const categoryName = sql<string | null>`(
    select c.name
    from categories c
    where c.id = products.category_id
  )`

  const conditions: SQL[] = [
    eq(products.businessId, input.businessId),
    eq(products.isActive, true),
    isNull(products.deletedAt),
  ]

  if (input.categoryId) conditions.push(eq(products.categoryId, input.categoryId))

  const needle = input.query?.trim()
  if (needle) {
    const pattern = `%${needle}%`
    const search = or(
      like(products.name, pattern),
      like(products.sku, pattern),
      like(products.barcode, pattern),
    )
    if (search) conditions.push(search)
  }

  const rows = await orm
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      barcode: products.barcode,
      unit: products.unit,
      price: products.sellPrice,
      costPrice: products.costPrice,
      stock,
      trackStock: products.trackStock,
      lowStockThreshold: products.lowStockThreshold,
      taxRateId: products.taxRateId,
      taxBps: sql<number>`coalesce((select tr.rate_bps from tax_rates tr where tr.id = products.tax_rate_id), 0)`,
      taxInclusive: sql<number>`coalesce((select tr.is_inclusive from tax_rates tr where tr.id = products.tax_rate_id), 1)`,
      description: products.description,
      categoryId: products.categoryId,
      categoryName,
      version: products.version,
    })
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.sortOrder), asc(products.name))

  if (rows.length === 0) return []

  const variantRows = await orm
    .select({
      id: productVariants.id,
      productId: productVariants.productId,
      name: productVariants.name,
      sku: productVariants.sku,
      barcode: productVariants.barcode,
      price: productVariants.sellPrice,
      costPrice: productVariants.costPrice,
      isDefault: productVariants.isDefault,
      stock: sql<number>`coalesce((
        select sum(sl.qty)
        from stock_levels sl
        where sl.variant_id = product_variants.id
          and sl.outlet_id = ${input.outletId}
      ), 0)`,
    })
    .from(productVariants)
    .where(
      and(
        inArray(
          productVariants.productId,
          rows.map((row) => row.id),
        ),
        isNull(productVariants.deletedAt),
      ),
    )
    .orderBy(asc(productVariants.sortOrder), asc(productVariants.name))

  const tierRows = await orm
    .select({
      id: productPriceTiers.id,
      productId: productPriceTiers.productId,
      minQty: productPriceTiers.minQty,
      totalPrice: productPriceTiers.totalPrice,
      label: productPriceTiers.label,
    })
    .from(productPriceTiers)
    .where(
      and(
        inArray(
          productPriceTiers.productId,
          rows.map((row) => row.id),
        ),
        isNull(productPriceTiers.deletedAt),
      ),
    )
    .orderBy(asc(productPriceTiers.minQty))

  const tiersByProduct = new Map<string, CatalogPriceTier[]>()
  for (const tier of tierRows) {
    const list = tiersByProduct.get(tier.productId) ?? []
    list.push({
      id: tier.id,
      minQty: tier.minQty,
      totalPrice: tier.totalPrice,
      label: tier.label,
    })
    tiersByProduct.set(tier.productId, list)
  }

  const variantsByProduct = new Map<string, CatalogVariant[]>()
  for (const variant of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      barcode: variant.barcode,
      price: variant.price,
      costPrice: variant.costPrice,
      stock: variant.stock,
      isDefault: variant.isDefault,
    })
    variantsByProduct.set(variant.productId, list)
  }

  return rows.map((row) => ({
    ...row,
    taxBps: Number(row.taxBps) || 0,
    taxInclusive: Boolean(row.taxInclusive),
    variants: variantsByProduct.get(row.id) ?? [],
    priceTiers: tiersByProduct.get(row.id) ?? [],
  }))
}

export async function listCategories(orm: Orm, businessId: string): Promise<CatalogCategory[]> {
  return orm
    .select({
      id: categories.id,
      name: categories.name,
      sortOrder: categories.sortOrder,
    })
    .from(categories)
    .where(and(eq(categories.businessId, businessId), isNull(categories.deletedAt)))
    .orderBy(asc(categories.sortOrder), asc(categories.name))
}
