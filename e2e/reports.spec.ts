import { expect, test } from '@playwright/test'

test('laporan menampilkan omzet, pembayaran, produk, dan ekspor CSV', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await page.locator('aside[aria-label="Pesanan"]').getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()
  await page
    .getByRole('dialog', { name: 'Struk' })
    .getByRole('button', { name: 'Tutup' })
    .nth(1)
    .click()

  await page.getByRole('link', { name: 'Laporan' }).first().click()
  await expect(page.getByRole('heading', { name: 'Laporan' })).toBeVisible()
  await expect(page.getByText('Rp 6.400').first()).toBeVisible()
  await expect(page.getByText('Indomie Goreng').first()).toBeVisible()
  await expect(page.getByText('Tunai').first()).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Ekspor CSV' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^laporan-.*\.csv$/)
})
