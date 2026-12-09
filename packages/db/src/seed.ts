import { uuidv7 } from '@jualinaja/core'
import type { SqliteDriver, SqlValue } from './driver.ts'

export const DEMO_BUSINESS_ID = '01900000-0000-7000-8000-000000000001'
export const DEMO_OUTLET_ID = '01900000-0000-7000-8000-000000000002'
export const DEMO_USER_ID = '01900000-0000-7000-8000-000000000003'
export const DEMO_DEVICE_ID = '01900000-0000-7000-8000-000000000005'
export const DEMO_TAX_RATE_ID = '01900000-0000-7000-8000-000000000006'

export const CATEGORY_IDS = {
  sembako: '01900000-0000-7000-8000-000000000010',
  minuman: '01900000-0000-7000-8000-000000000011',
  rumahTangga: '01900000-0000-7000-8000-000000000012',
} as const

export const CATEGORIES = [
  { key: 'sembako', name: 'Sembako', sortOrder: 1 },
  { key: 'minuman', name: 'Minuman', sortOrder: 2 },
  { key: 'rumahTangga', name: 'Rumah Tangga', sortOrder: 3 },
] as const

export interface SeedVariant {
  readonly name: string
  readonly sku: string
  readonly barcode: string
  readonly price: number
  readonly cost: number
  readonly stock: number
}

export interface SeedProduct {
  readonly name: string
  readonly sku: string
  readonly barcode: string
  readonly unit: string
  readonly price: number
  readonly cost: number
  readonly stock: number
  readonly category: keyof typeof CATEGORY_IDS
  readonly variants?: readonly SeedVariant[]
}

export const PRODUCTS: readonly SeedProduct[] = [
  {
    name: 'Beras Premium 5 kg',
    sku: 'BRS-5',
    barcode: '8991002100011',
    unit: 'karung',
    price: 68_000,
    cost: 62_000,
    stock: 0,
    category: 'sembako',
    variants: [
      {
        name: '5 kg',
        sku: 'BRS-5',
        barcode: '8991002100011',
        price: 68_000,
        cost: 62_000,
        stock: 24,
      },
      {
        name: '10 kg',
        sku: 'BRS-10',
        barcode: '8991002100028',
        price: 132_000,
        cost: 121_000,
        stock: 8,
      },
    ],
  },
  {
    name: 'Minyak Goreng 2 L',
    sku: 'MYK-2',
    barcode: '8991002100035',
    unit: 'pouch',
    price: 35_500,
    cost: 32_000,
    stock: 0,
    category: 'sembako',
    variants: [
      {
        name: '1 L',
        sku: 'MYK-1',
        barcode: '8991002100042',
        price: 18_500,
        cost: 16_800,
        stock: 12,
      },
      {
        name: '2 L',
        sku: 'MYK-2',
        barcode: '8991002100035',
        price: 35_500,
        cost: 32_000,
        stock: 18,
      },
    ],
  },
  {
    name: 'Gula Pasir 1 kg',
    sku: 'GLA-1',
    barcode: '8991002100059',
    unit: 'kg',
    price: 17_000,
    cost: 15_500,
    stock: 32,
    category: 'sembako',
  },
  {
    name: 'Telur Ayam 1 kg',
    sku: 'TLR-1',
    barcode: '8991002100066',
    unit: 'kg',
    price: 29_000,
    cost: 26_500,
    stock: 15,
    category: 'sembako',
  },
  {
    name: 'Indomie Goreng',
    sku: 'IDM-G',
    barcode: '8991002100073',
    unit: 'pcs',
    price: 3_200,
    cost: 2_850,
    stock: 120,
    category: 'sembako',
  },
  {
    name: 'Aqua 600 ml',
    sku: 'AQA-600',
    barcode: '8991002100080',
    unit: 'botol',
    price: 4_000,
    cost: 3_200,
    stock: 96,
    category: 'minuman',
  },
  {
    name: 'Teh Pucuk 350 ml',
    sku: 'TPC-350',
    barcode: '8991002100097',
    unit: 'botol',
    price: 5_000,
    cost: 4_200,
    stock: 72,
    category: 'minuman',
  },
  {
    name: 'Kopi Kapal Api',
    sku: 'KPA-S',
    barcode: '8991002100103',
    unit: 'sachet',
    price: 2_500,
    cost: 2_000,
    stock: 150,
    category: 'minuman',
  },
  {
    name: 'Sabun Lifebuoy 75 g',
    sku: 'LFB-75',
    barcode: '8991002100110',
    unit: 'pcs',
    price: 4_800,
    cost: 4_000,
    stock: 40,
    category: 'rumahTangga',
  },
  {
    name: 'Sampo Sunsilk 170 ml',
    sku: 'SNK-170',
    barcode: '8991002100127',
    unit: 'botol',
    price: 22_000,
    cost: 19_500,
    stock: 12,
    category: 'rumahTangga',
  },
  {
    name: 'Rinso Cair 800 ml',
    sku: 'RNS-800',
    barcode: '8991002100134',
    unit: 'pouch',
    price: 21_500,
    cost: 19_000,
    stock: 9,
    category: 'rumahTangga',
  },
  {
    name: 'Roti Tawar Sari Roti',
    sku: 'SRT-1',
    barcode: '8991002100141',
    unit: 'bungkus',
    price: 16_500,
    cost: 14_800,
    stock: 0,
    category: 'sembako',
  },
  {
    name: 'Susu UHT Ultra 250 ml',
    sku: 'ULT-250',
    barcode: '8991002100158',
    unit: 'kotak',
    price: 6_500,
    cost: 5_500,
    stock: 48,
    category: 'minuman',
  },
  {
    name: 'Tisu Paseo 250 lembar',
    sku: 'PSO-250',
    barcode: '8991002100165',
    unit: 'pak',
    price: 18_500,
    cost: 16_000,
    stock: 20,
    category: 'rumahTangga',
  },
  {
    name: 'Baterai ABC AA isi 2',
    sku: 'ABC-AA2',
    barcode: '8991002100172',
    unit: 'pak',
    price: 9_000,
    cost: 7_500,
    stock: 30,
    category: 'rumahTangga',
  },
  {
    name: 'Kecap Bango 135 ml',
    sku: 'BGO-135',
    barcode: '8991002100189',
    unit: 'botol',
    price: 8_500,
    cost: 7_200,
    stock: 26,
    category: 'sembako',
  },
  {
    name: 'Garam Refina 500 g',
    sku: 'GRM-500',
    barcode: '8991002100196',
    unit: 'pcs',
    price: 4_000,
    cost: 3_200,
    stock: 35,
    category: 'sembako',
  },
  {
    name: 'Sarden ABC 155 g',
    sku: 'SRD-155',
    barcode: '8991002100202',
    unit: 'kaleng',
    price: 12_500,
    cost: 10_800,
    stock: 22,
    category: 'sembako',
  },
  {
    name: 'Chitato Sapi Panggang 68 g',
    sku: 'CHT-68',
    barcode: '8991002100219',
    unit: 'pcs',
    price: 11_500,
    cost: 9_800,
    stock: 40,
    category: 'sembako',
  },
  {
    name: 'Pepsodent 120 g',
    sku: 'PPS-120',
    barcode: '8991002100226',
    unit: 'pcs',
    price: 9_500,
    cost: 8_200,
    stock: 28,
    category: 'rumahTangga',
  },
]

export function productId(index: number): string {
  return `01900000-0000-7000-8000-${String(101 + index).padStart(12, '0')}`
}

export function variantId(index: number, variantIndex: number): string {
  return `01900000-0000-7000-8000-${String(201 + index * 10 + variantIndex).padStart(12, '0')}`
}

async function insertRow(
  tx: SqliteDriver,
  table: string,
  row: Readonly<Record<string, SqlValue>>,
): Promise<void> {
  const columns = Object.keys(row)
  const placeholders = columns.map(() => '?').join(', ')
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
  await tx.run(
    sql,
    columns.map((column) => row[column] ?? null),
  )
}

export interface SeedOptions {
  readonly now?: number
}

export interface SeedResult {
  readonly seeded: boolean
  readonly businessId: string
}

/**
 * Seed 1 bisnis, 1 outlet, 3 kategori, 20 produk (2 dengan varian), 1 kasir.
 * Modifier F&B sengaja belum ada; UI modifier digeser ke v1.1.
 */
export async function seedDemoData(
  driver: SqliteDriver,
  options: SeedOptions = {},
): Promise<SeedResult> {
  const existing = await driver.all<{ id: string }>('SELECT id FROM businesses LIMIT 1')
  if (existing.length > 0) {
    return { seeded: false, businessId: existing[0]?.id ?? DEMO_BUSINESS_ID }
  }

  const now = options.now ?? Date.now()

  await driver.transaction(async (tx) => {
    await insertRow(tx, 'businesses', {
      id: DEMO_BUSINESS_ID,
      name: 'Toko Contoh',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      created_at: now,
      updated_at: now,
    })

    await insertRow(tx, 'outlets', {
      id: DEMO_OUTLET_ID,
      business_id: DEMO_BUSINESS_ID,
      code: 'TKO',
      name: 'Toko Contoh',
      address: 'Jl. Melati No. 12',
      phone: '081234567890',
      tax_mode: 'inclusive',
      service_charge_bps: 0,
      rounding_to: 100,
      receipt_settings: JSON.stringify({}),
      is_active: 1,
      created_at: now,
      updated_at: now,
    })

    await insertRow(tx, 'users', {
      id: DEMO_USER_ID,
      name: 'Rina',
      email: 'rina@example.com',
      phone: '081234567890',
      password_hash: null,
      pin_hash: null,
      status: 'active',
      created_at: now,
      updated_at: now,
    })

    await insertRow(tx, 'memberships', {
      id: '01900000-0000-7000-8000-000000000004',
      user_id: DEMO_USER_ID,
      business_id: DEMO_BUSINESS_ID,
      role: 'cashier',
      outlet_scope: JSON.stringify('all'),
      created_at: now,
      updated_at: now,
    })

    await insertRow(tx, 'devices', {
      id: DEMO_DEVICE_ID,
      business_id: DEMO_BUSINESS_ID,
      outlet_id: DEMO_OUTLET_ID,
      name: 'Kasir web',
      platform: 'web',
      app_version: '0.0.0',
      status: 'active',
      last_seen_at: now,
      created_at: now,
    })

    await insertRow(tx, 'tax_rates', {
      id: DEMO_TAX_RATE_ID,
      business_id: DEMO_BUSINESS_ID,
      name: 'Tanpa pajak',
      rate_bps: 0,
      is_inclusive: 1,
      is_default: 1,
      created_at: now,
      updated_at: now,
    })

    for (const category of CATEGORIES) {
      await insertRow(tx, 'categories', {
        id: CATEGORY_IDS[category.key],
        business_id: DEMO_BUSINESS_ID,
        name: category.name,
        sort_order: category.sortOrder,
        parent_id: null,
        created_at: now,
        updated_at: now,
      })
    }

    let stockMovementCount = 0
    const addStock = async (input: {
      productId: string
      variantId: string | null
      qty: number
      unitCost: number
    }) => {
      const variantKey = input.variantId ?? ''
      await insertRow(tx, 'stock_levels', {
        id: uuidv7(now),
        outlet_id: DEMO_OUTLET_ID,
        product_id: input.productId,
        variant_id: input.variantId,
        variant_key: variantKey,
        qty: input.qty,
        updated_at: now,
      })
      await insertRow(tx, 'stock_movements', {
        id: uuidv7(now + stockMovementCount),
        business_id: DEMO_BUSINESS_ID,
        outlet_id: DEMO_OUTLET_ID,
        product_id: input.productId,
        variant_id: input.variantId,
        qty_delta: input.qty,
        type: 'adjustment',
        reference_type: 'seed',
        reference_id: null,
        unit_cost: input.unitCost,
        note: 'Saldo awal',
        created_by: DEMO_USER_ID,
        created_at: now,
      })
      stockMovementCount += 1
    }

    for (const [index, product] of PRODUCTS.entries()) {
      const id = productId(index)
      await insertRow(tx, 'products', {
        id,
        business_id: DEMO_BUSINESS_ID,
        category_id: CATEGORY_IDS[product.category],
        tax_rate_id: DEMO_TAX_RATE_ID,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        unit: product.unit,
        description: null,
        image_key: null,
        sell_price: product.price,
        cost_price: product.cost,
        track_stock: 1,
        low_stock_threshold: 5,
        is_active: 1,
        sort_order: index + 1,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      })

      if (product.variants && product.variants.length > 0) {
        for (const [variantIndex, variant] of product.variants.entries()) {
          const idVariant = variantId(index, variantIndex)
          await insertRow(tx, 'product_variants', {
            id: idVariant,
            product_id: id,
            name: variant.name,
            sku: variant.sku,
            barcode: variant.barcode,
            sell_price: variant.price,
            cost_price: variant.cost,
            is_default: variantIndex === 0 ? 1 : 0,
            sort_order: variantIndex + 1,
            version: 1,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          })
          await addStock({
            productId: id,
            variantId: idVariant,
            qty: variant.stock,
            unitCost: variant.cost,
          })
        }
      } else {
        await addStock({
          productId: id,
          variantId: null,
          qty: product.stock,
          unitCost: product.cost,
        })
      }
    }
  })

  return { seeded: true, businessId: DEMO_BUSINESS_ID }
}
