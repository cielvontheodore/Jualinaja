import { and, eq } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { settings } from '../schema.ts'

export type SettingScope = 'business' | 'outlet' | 'device'

export async function getSetting<T>(
  database: Database,
  scope: SettingScope,
  scopeId: string,
  key: string,
): Promise<T | null> {
  const [row] = await database.orm
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.scope, scope), eq(settings.scopeId, scopeId), eq(settings.key, key)))
    .limit(1)

  return row ? (row.value as T) : null
}

export async function setSetting(
  database: Database,
  scope: SettingScope,
  scopeId: string,
  key: string,
  value: unknown,
  now = Date.now(),
): Promise<void> {
  await database.orm
    .insert(settings)
    .values({ scope, scopeId, key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: [settings.scope, settings.scopeId, settings.key],
      set: { value, updatedAt: now },
    })
}

export async function deleteSetting(
  database: Database,
  scope: SettingScope,
  scopeId: string,
  key: string,
): Promise<void> {
  await database.orm
    .delete(settings)
    .where(and(eq(settings.scope, scope), eq(settings.scopeId, scopeId), eq(settings.key, key)))
}

export async function listSettings(
  database: Database,
  scope: SettingScope,
  scopeId: string,
): Promise<Readonly<Record<string, unknown>>> {
  const rows = await database.orm
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(and(eq(settings.scope, scope), eq(settings.scopeId, scopeId)))

  return Object.fromEntries(rows.map((row) => [row.key, row.value]))
}
