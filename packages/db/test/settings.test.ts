import { beforeEach, describe, expect, it } from 'vitest'
import { type Database, openDatabase } from '../src/database.ts'
import { createNodeDriver } from '../src/drivers/node.ts'
import {
  deleteSetting,
  getSetting,
  listSettings,
  setSetting,
} from '../src/repositories/settings.ts'
import { DEMO_DEVICE_ID } from '../src/seed.ts'

interface PrinterConfig {
  readonly connection: 'html' | 'usb' | 'serial'
  readonly paper: 58 | 80
}

let database: Database

beforeEach(async () => {
  database = await openDatabase(createNodeDriver(), { seed: true })
})

describe('settings repository', () => {
  it('returns null for a missing key', async () => {
    expect(await getSetting(database, 'device', DEMO_DEVICE_ID, 'printer')).toBeNull()
  })

  it('stores and updates JSON values', async () => {
    await setSetting(database, 'device', DEMO_DEVICE_ID, 'printer', {
      connection: 'usb',
      paper: 58,
    })

    expect(await getSetting<PrinterConfig>(database, 'device', DEMO_DEVICE_ID, 'printer')).toEqual({
      connection: 'usb',
      paper: 58,
    })

    await setSetting(
      database,
      'device',
      DEMO_DEVICE_ID,
      'printer',
      { connection: 'serial', paper: 80 },
      1_800_000_000_000,
    )

    const rows = await database.driver.all<{ updated_at: number }>(
      "SELECT updated_at FROM settings WHERE scope = 'device'",
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.updated_at).toBe(1_800_000_000_000)
    expect(await getSetting<PrinterConfig>(database, 'device', DEMO_DEVICE_ID, 'printer')).toEqual({
      connection: 'serial',
      paper: 80,
    })
  })

  it('keeps scopes isolated', async () => {
    await setSetting(database, 'device', DEMO_DEVICE_ID, 'printer', { paper: 58 })
    await setSetting(database, 'outlet', 'outlet-1', 'printer', { paper: 80 })

    expect(await getSetting(database, 'device', DEMO_DEVICE_ID, 'printer')).toEqual({
      paper: 58,
    })
    expect(await getSetting(database, 'outlet', 'outlet-1', 'printer')).toEqual({ paper: 80 })
  })

  it('lists and deletes settings', async () => {
    await setSetting(database, 'device', DEMO_DEVICE_ID, 'printer', { paper: 58 })
    await setSetting(database, 'device', DEMO_DEVICE_ID, 'drawer', { enabled: true })

    expect(await listSettings(database, 'device', DEMO_DEVICE_ID)).toEqual({
      printer: { paper: 58 },
      drawer: { enabled: true },
    })

    await deleteSetting(database, 'device', DEMO_DEVICE_ID, 'printer')
    expect(await listSettings(database, 'device', DEMO_DEVICE_ID)).toEqual({
      drawer: { enabled: true },
    })
  })
})
