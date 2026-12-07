import { deleteSetting, getSetting, setSetting } from '@jualinaja/db'
import { getDatabase } from '../db'
import { SESSION } from './session'

const QRIS_KEY = 'qris'
export const MAX_QRIS_BYTES = 1_500_000

export interface QrisConfig {
  readonly imageDataUrl: string
  readonly updatedAt: number
}

export function normalizeQrisConfig(value: unknown): QrisConfig | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Partial<QrisConfig>
  if (typeof input.imageDataUrl !== 'string') return null
  if (!input.imageDataUrl.startsWith('data:image/')) return null
  return {
    imageDataUrl: input.imageDataUrl,
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : 0,
  }
}

export async function loadQrisConfig(): Promise<QrisConfig | null> {
  const database = await getDatabase()
  const saved = await getSetting<unknown>(database, 'outlet', SESSION.outletId, QRIS_KEY)
  return normalizeQrisConfig(saved)
}

export async function saveQrisConfig(imageDataUrl: string): Promise<QrisConfig> {
  if (!imageDataUrl.startsWith('data:image/')) {
    throw new Error('File QRIS harus berupa gambar.')
  }
  const config: QrisConfig = { imageDataUrl, updatedAt: Date.now() }
  const database = await getDatabase()
  await setSetting(database, 'outlet', SESSION.outletId, QRIS_KEY, config)
  return config
}

export async function clearQrisConfig(): Promise<void> {
  const database = await getDatabase()
  await deleteSetting(database, 'outlet', SESSION.outletId, QRIS_KEY)
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Gagal membaca file gambar.'))
    }
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'))
    reader.readAsDataURL(file)
  })
}
