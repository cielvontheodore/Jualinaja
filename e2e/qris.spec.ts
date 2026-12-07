import { expect, test } from '@playwright/test'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

test('QRIS statis tampil di pembayaran dan referensi tercetak', async ({ page }) => {
  await page.goto('/pengaturan')
  await page.getByRole('heading', { name: 'QRIS statis' }).waitFor()
  await page.getByLabel('Gambar QRIS').setInputFiles({
    name: 'qris.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  })
  await expect(page.getByText('Gambar QRIS disimpan di perangkat ini.')).toBeVisible()
  await expect(page.getByAltText('QRIS merchant')).toBeVisible()

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await page.locator('aside[aria-label="Pesanan"]').getByRole('button', { name: /Bayar/ }).click()

  const payment = page.getByRole('dialog')
  await expect(payment.getByRole('button', { name: 'Transfer' })).toBeVisible()
  await expect(payment.getByRole('button', { name: 'E-wallet' })).toBeVisible()
  await payment.getByRole('button', { name: 'QRIS', exact: true }).click()
  await expect(payment.getByAltText('QRIS merchant')).toBeVisible()

  const confirm = payment.getByRole('button', { name: 'Konfirmasi bayar' })
  await expect(confirm).toBeDisabled()

  await payment.getByLabel('Referensi QRIS').fill('QR-12345')
  await expect(confirm).toBeEnabled()
  await confirm.click()

  const receipt = page.getByRole('dialog', { name: 'Struk' })
  await expect(receipt).toBeVisible({ timeout: 20_000 })
  await expect(receipt.getByText('QRIS', { exact: true })).toBeVisible()
  await expect(receipt.getByText('Ref: QR-12345')).toBeVisible()
  await receipt.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Riwayat' }).first().click()
  await page.locator('tbody tr').first().click()
  await expect(page.getByRole('dialog', { name: 'Struk' }).getByText('Ref: QR-12345')).toBeVisible()
})
