import { expect, test } from '@playwright/test'

test('metode bayar mengikuti setting dan footer struk tampil', async ({ page }) => {
  await page.goto('/pengaturan')
  await page.getByLabel('QRIS', { exact: true }).uncheck()
  await page.getByLabel('Catatan footer struk (opsional)').fill('IG @uji')
  await page.getByRole('button', { name: 'Simpan profil' }).click()
  await page.waitForTimeout(1500)

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Kas awal').fill('50000')
  await page.getByRole('dialog').getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await page.locator('aside[aria-label="Pesanan"]').getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await expect(payment.getByRole('button', { name: 'QRIS', exact: true })).toHaveCount(0)
  await expect(payment.getByRole('button', { name: 'Kartu' })).toHaveCount(0)
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()
  await expect(page.getByRole('dialog', { name: 'Struk' }).getByText('IG @uji')).toBeVisible()
})
