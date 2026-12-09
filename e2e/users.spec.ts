import { expect, test } from '@playwright/test'

test('tambah kasir dengan PIN, ganti kasir, dan audit tercatat', async ({ page }) => {
  await page.goto('/pengaturan')
  await page.getByRole('button', { name: 'Tambah kasir' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tambah kasir' })
  await dialog.getByLabel('Nama').fill('Sari')
  await dialog.getByLabel('PIN baru').fill('246810')
  await dialog.getByLabel('Ulangi PIN').fill('246810')
  await dialog.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText('Kasir "Sari" ditambahkan.')).toBeVisible()
  await expect(page.locator('li').filter({ hasText: 'Tambah pengguna' })).toBeVisible()

  await page.getByRole('button', { name: 'Ganti kasir' }).click()
  const switchDialog = page.getByRole('dialog', { name: 'Ganti kasir' })
  await switchDialog.getByRole('button', { name: /Sari/ }).click()
  await switchDialog.getByLabel('PIN kasir').fill('246810')
  await switchDialog.getByRole('button', { name: 'Masuk sebagai Sari' }).click()
  await page.waitForTimeout(1500)
  await expect(page.getByText('Sari').first()).toBeVisible()
  await expect(page.getByText('Akses ditolak')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pengaturan' })).toHaveCount(0)
})
