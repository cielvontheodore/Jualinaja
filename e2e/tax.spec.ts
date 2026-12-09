import { expect, test } from '@playwright/test'

test('pajak default eksklusif ikut dihitung di kasir dan struk', async ({ page }) => {
  await page.goto('/pengaturan')
  await page.getByLabel('Tarif (%)').fill('10')
  await page.getByLabel('Pajak ditambahkan ke total').check()
  await page.getByRole('button', { name: 'Simpan pajak' }).click()
  await expect(
    page.getByText('Tarif pajak disimpan. Produk yang kena pajak memakai tarif ini.'),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Kas awal').fill('50000')
  await page.getByRole('dialog').getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await page.locator('aside[aria-label="Pesanan"]').getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await expect(payment.getByText('Rp 3.500').first()).toBeVisible()
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()

  const receipt = page.getByRole('dialog', { name: 'Struk' })
  await expect(receipt.getByText('Pajak')).toBeVisible()
  await expect(receipt.getByText('Rp 320')).toBeVisible()
  await expect(receipt.getByText('Rp 3.500').first()).toBeVisible()
})
