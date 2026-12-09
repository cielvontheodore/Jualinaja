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
