import { expect, test } from '@playwright/test'

test('sesuaikan stok dan tampilkan badge stok rendah di kasir', async ({ page }) => {
  await page.goto('/stok')
  await expect(page.getByRole('heading', { name: 'Stok' })).toBeVisible()

  const row = page.getByRole('row').filter({ hasText: 'Indomie Goreng' })
  await row.getByRole('button', { name: 'Sesuaikan' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sesuaikan stok' })
  await dialog.getByLabel('Stok hitung').fill('3')
  await dialog.getByLabel('Alasan').fill('Rusak sebagian')
  await dialog.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(/disesuaikan/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Indomie Goreng' })).toContainText('3 pcs')

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  const search = page.getByPlaceholder('Cari produk atau scan barcode')
  await search.fill('Indomie')
  await expect(page.getByText('Stok rendah')).toBeVisible()
})

test('opname mencatat selisih dan muncul di riwayat', async ({ page }) => {
  await page.goto('/stok')
  await page.getByRole('button', { name: 'Opname', exact: true }).first().click()

  const row = page.getByRole('row').filter({ hasText: 'Gula Pasir 1 kg' })
  await row.locator('input').fill('30')
  await page.getByLabel('Catatan opname').fill('Opname sore')
  await page.getByRole('button', { name: /Simpan 1 selisih/ }).click()
  await expect(page.getByText('1 item opname disimpan.')).toBeVisible()

  await page.getByRole('button', { name: 'Riwayat', exact: true }).click()
  const history = page.getByRole('row').filter({ hasText: 'Gula Pasir 1 kg' }).first()
  await expect(history).toContainText('Opname')
  await expect(history).toContainText('-2')
  await expect(history).toContainText('Opname sore')
})
