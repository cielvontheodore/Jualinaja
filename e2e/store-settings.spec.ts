import { expect, test } from '@playwright/test'

test('ubah profil toko dan unduh backup lokal', async ({ page }) => {
  await page.goto('/pengaturan')
  await expect(page.getByRole('heading', { name: 'Profil toko & backup' })).toBeVisible()

  await page.getByLabel('Nama outlet').fill('Toko Baru')
  await page.getByLabel('Alamat').fill('Jl. Baru No. 1')
  await page.getByRole('button', { name: 'Simpan profil' }).click()
  await page.waitForTimeout(1500)
  await expect(page.getByText('Toko Baru').first()).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh backup' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^jualinaja-backup-.*\.json$/)
})
