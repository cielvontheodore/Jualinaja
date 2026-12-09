import { applySyncChange, deleteSyncConflict, getSyncConflict } from '@jualinaja/db'
import { getDatabase } from '../../db'
import { fetchCatalog } from './api'
import { loadSyncConfig } from './config'

interface ConflictRemote {
  readonly server?: { readonly id?: string }
  readonly rowId?: string
}

export async function resolveConflictFromServer(conflictId: string): Promise<void> {
  const config = loadSyncConfig()
  if (!config) throw new Error('Perangkat belum terhubung ke server')

  const database = await getDatabase()
  const conflict = await getSyncConflict(database, conflictId)
  if (!conflict) return

  if (conflict.entity !== 'product') {
    throw new Error('Resolusi otomatis baru tersedia untuk produk')
  }

  const remote = (conflict.remote ?? {}) as ConflictRemote
  const productId = remote.server?.id ?? conflict.rowId
  if (!productId) throw new Error('ID produk server tidak diketahui')

  const catalog = await fetchCatalog(config.serverUrl, config.token, config.outletId)
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) throw new Error('Produk tidak ditemukan di server')

  const now = Date.now()
  await applySyncChange(database, {
    businessId: config.businessId,
    entity: 'product',
    rowId: product.id,
    op: 'update',
    payload: {
      product: {
        id: product.id,
        businessId: config.businessId,
        categoryId: product.categoryId,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        unit: product.unit,
        description: null,
        sellPrice: product.price,
        costPrice: product.costPrice,
        trackStock: product.trackStock,
        isActive: true,
        version: product.version,
        updatedAt: now,
      },
      variants: product.variants.map((variant, index) => ({
        id: variant.id,
        productId: product.id,
        name: variant.name,
        sku: variant.sku,
        barcode: variant.barcode,
        sellPrice: variant.price,
        costPrice: variant.costPrice,
        isDefault: variant.isDefault,
        sortOrder: index,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })),
    },
  })

  await deleteSyncConflict(database, conflictId)
}
