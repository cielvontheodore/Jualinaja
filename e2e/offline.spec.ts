import { expect, test } from '@playwright/test'

test('transaksi tetap jalan saat offline dan tercatat di outbox', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()
  await expect(page.getByRole('button', { name: /Shift \d{2}\.\d{2}/ })).toBeVisible()

  await context.setOffline(true)

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  const cart = page.locator('aside[aria-label="Pesanan"]')
  await cart.getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()
  await expect(page.getByText('Terima kasih')).toBeVisible()

  const receipt = page.getByRole('dialog')
  await receipt.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Sinkron' }).first().click()
  await expect(page.getByRole('heading', { name: 'Sinkronisasi' })).toBeVisible()
  await expect(page.getByText('sale.create')).toBeVisible()
  await context.setOffline(false)
})
