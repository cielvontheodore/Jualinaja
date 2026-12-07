import { expect, test } from '@playwright/test'

test('refund parsial mengembalikan item, mencatat outbox, dan memblokir void', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()
  await expect(page.getByRole('button', { name: /Shift \d{2}\.\d{2}/ })).toBeVisible()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await grid.filter({ hasText: 'Indomie Goreng' }).click()

  const cart = page.locator('aside[aria-label="Pesanan"]')
  await cart.getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()
  await expect(page.getByText('Terima kasih')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Riwayat' }).first().click()
  const row = page.locator('tbody tr').first()
  await expect(row).toContainText('6.400')

  await row.getByRole('button', { name: 'Refund', exact: true }).click()
  const refund = page.getByRole('dialog')
  await expect(refund.getByText('Refund transaksi')).toBeVisible()

  await refund.getByRole('checkbox').first().check()
  await refund.getByLabel('Qty refund Indomie Goreng').fill('1')
  await refund.getByLabel('Metode refund').selectOption('cash')
  await refund.getByLabel('Alasan refund').fill('Kemasan rusak')
  await refund.getByRole('button', { name: 'Refund', exact: true }).click()

  await expect(refund.getByText('Refund tercatat')).toBeVisible()
  await expect(refund.getByText('Rp 3.200')).toBeVisible()
  await refund.getByRole('button', { name: 'Selesai' }).click()

  await expect(row).toContainText('Refund sebagian')
  await expect(row).toContainText('3.200')
  await expect(row.getByRole('button', { name: 'Void' })).toHaveCount(0)

  await row.click()
  const receipt = page.getByRole('dialog')
  await expect(receipt.getByText('Refund sebagian: Rp 3.200')).toBeVisible()
  await receipt.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Sinkron' }).first().click()
  await expect(page.getByRole('heading', { name: 'Sinkronisasi' })).toBeVisible()
  await expect(page.getByText('sale.refund')).toBeVisible()
})
