import { expect, test } from '@playwright/test'

test('pengaturan printer tersimpan dan cetak tes HTML berjalan', async ({ page }) => {
  await page.goto('/pengaturan')
  await expect(page.getByRole('heading', { name: 'Pengaturan' })).toBeVisible()

  const connection = page.getByLabel('Koneksi')
  await expect(connection.locator('option[value="usb-native"]')).toBeDisabled()
  await expect(connection.locator('option[value="tcp"]')).toBeDisabled()

  await page.getByRole('button', { name: '58 mm' }).click()
  await page.getByLabel('Jumlah salinan').fill('2')
  await page.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(page.getByText('Pengaturan printer disimpan untuk perangkat ini.')).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: '58 mm' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Jumlah salinan')).toHaveValue('2')

  await page.getByRole('button', { name: 'Cetak tes' }).click()
  await expect(page.getByText('Dialog cetak browser dibuka.')).toBeVisible()
})
