import { and, asc, eq, isNull, like, or, type SQL, sql } from 'drizzle-orm'
import type { Orm } from '../orm.ts'
import { categories, products } from '../schema.ts'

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
  readonly categoryId: string | null
  readonly categoryName: string | null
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

  return orm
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
      categoryId: products.categoryId,
      categoryName,
    })
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.sortOrder), asc(products.name))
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
