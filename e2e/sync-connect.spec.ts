import { expect, test } from '@playwright/test'

test('halaman sinkronisasi menampilkan opsi pairing sebelum terhubung', async ({ page }) => {
  await page.goto('/sinkronisasi')
  await expect(page.getByRole('heading', { name: 'Sinkronisasi' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Hubungkan perangkat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Punya kode' })).toBeVisible()
  await expect(page.getByLabel('Kode pairing')).toBeVisible()

  await page.getByRole('button', { name: 'Login owner' }).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  await page.getByRole('button', { name: 'Belum punya akun? Daftar' }).click()
  await expect(page.getByLabel('Nama owner')).toBeVisible()
})

test('owner yang sudah terhubung bisa membuat kode pairing perangkat lain', async ({ page }) => {
  const expiresAt = Date.now() + 600_000
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/v1/sync/push') return route.fulfill({ json: { results: [] } })
    if (path === '/v1/sync/pull') {
      return route.fulfill({ json: { changes: [], nextCursor: 0, hasMore: false } })
    }
    if (path === '/v1/sync/stream') {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'retry: 5000\n\n',
      })
    }
    if (path === '/v1/auth/login') {
      return route.fulfill({
        json: {
          token: 'owner-token',
          user: { id: 'u1', name: 'Owner', email: 'owner@example.test' },
        },
      })
    }
    if (path === '/v1/me') {
      return route.fulfill({
        json: {
          user: { id: 'u1', name: 'Owner', email: 'owner@example.test' },
          onboarding: { businessId: 'biz-1', outletId: 'out-1', role: 'owner' },
        },
      })
    }
    if (path === '/v1/devices/pairings') {
      return route.fulfill({
        json: { code: '654321', expiresAt, qrPayload: 'jualinaja://pair?code=654321' },
      })
    }
    return route.fulfill({ status: 404, json: { error: 'not mocked' } })
  })

  await page.addInitScript(() => {
    localStorage.setItem(
      'jualinaja.sync.v1',
      JSON.stringify({
        serverUrl: '',
        token: 'device-token',
        deviceId: 'device-1',
        deviceName: 'Perangkat kasir',
        businessId: 'biz-1',
        outletId: 'out-1',
        userId: 'u1',
        connectedAt: Date.now(),
        lastSyncAt: Date.now(),
      }),
    )
  })

  await page.goto('/sinkronisasi')
  await expect(page.getByRole('heading', { name: 'Hubungkan perangkat lain' })).toBeVisible()
  await page.getByLabel('Email owner').fill('owner@example.test')
  await page.getByLabel('Password owner').fill('rahasia123')
  await page.getByRole('button', { name: 'Buat kode pairing' }).click()
  await expect(page.getByText('654321')).toBeVisible()
  await expect(page.getByText('Berlaku sampai')).toBeVisible()
})
