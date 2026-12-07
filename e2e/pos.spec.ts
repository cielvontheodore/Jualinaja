import { expect, test } from '@playwright/test'

test('jual tunai, struk, riwayat, dan tutup shift', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('100000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()
  await expect(page.getByRole('button', { name: /Shift \d{2}\.\d{2}/ })).toBeVisible()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await grid.filter({ hasText: 'Indomie Goreng' }).click()

  const cart = page.locator('aside[aria-label="Pesanan"]')
  await expect(cart.getByText('2 item')).toBeVisible()
  await cart.getByRole('button', { name: /Bayar/ }).click()

  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()

  await expect(page.getByText('Terima kasih')).toBeVisible()
  const receipt = page.getByRole('dialog')
  await expect(receipt.getByText(/^TKO-\d{6}-KSR1-\d{4}$/)).toBeVisible()
  await expect(receipt.getByText('Rp 6.400').first()).toBeVisible()
  await receipt.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.reload()

  await page.getByRole('link', { name: 'Riwayat' }).first().click()
  await expect(page).toHaveURL(/\/riwayat$/)
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('6.400')

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  await page.getByRole('button', { name: /Shift \d{2}\.\d{2}/ }).click()
  const shiftMenu = page.getByRole('dialog')
  await expect(shiftMenu.getByText('106.400')).toBeVisible()
  await shiftMenu.getByRole('button', { name: 'Tutup shift' }).click()

  const closeShift = page.getByRole('dialog')
  await closeShift.getByRole('button', { name: 'Uang pas' }).click()
  await closeShift.getByRole('button', { name: 'Tutup shift' }).click()
  await expect(page.getByText('Kas cocok')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Selesai' }).click()
  await expect(page.getByRole('button', { name: 'Buka shift', exact: true })).toBeVisible()
})

test('diskon item, catatan, dan void transaksi', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()
  await expect(page.getByRole('button', { name: /Shift \d{2}\.\d{2}/ })).toBeVisible()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()

  const cart = page.locator('aside[aria-label="Pesanan"]')
  await cart.getByRole('button', { name: 'Diskon', exact: true }).click()
  const discount = page.getByRole('dialog')
  await discount.getByLabel('Diskon (%)').fill('10')
  await expect(discount.getByText('−Rp 320')).toBeVisible()
  await discount.getByRole('button', { name: 'Simpan' }).click()

  await cart.getByRole('button', { name: 'Catatan', exact: true }).click()
  const note = page.getByRole('dialog')
  await note.getByLabel('Catatan (opsional)').fill('pedas')
  await note.getByRole('button', { name: 'Simpan' }).click()

  await expect(cart.getByText('Diskon −Rp 320')).toBeVisible()
  await expect(cart.getByText('Catatan: pedas')).toBeVisible()
  await expect(cart.getByText('Rp 2.900').first()).toBeVisible()

  await cart.getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()

  await expect(page.getByText('Terima kasih')).toBeVisible()
  const receipt = page.getByRole('dialog')
  await expect(receipt.getByText('Diskon item').first()).toBeVisible()
  await expect(receipt.getByText('pedas')).toBeVisible()
  await receipt.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Riwayat' }).first().click()
  const row = page.locator('tbody tr').first()
  await expect(row).toContainText('2.900')

  await row.getByRole('button', { name: 'Void' }).click()
  const voidDialog = page.getByRole('dialog')
  await voidDialog.getByLabel('Alasan (opsional)').fill('Salah input')
  await voidDialog.getByLabel('PIN kasir').fill('1234')
  await voidDialog.getByRole('button', { name: 'Void transaksi' }).click()
  await expect(page.getByText('Transaksi dibatalkan')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Selesai' }).click()

  await expect(row).toContainText('Void')
  await expect(row.getByRole('button', { name: 'Void' })).toHaveCount(0)
  await row.click()
  await expect(page.getByRole('dialog').getByText('TRANSAKSI DIBATALKAN')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Sinkron' }).first().click()
  await expect(page.getByRole('heading', { name: 'Sinkronisasi' })).toBeVisible()
  await expect(page.getByText('sale.create')).toBeVisible()
  await expect(page.getByText('sale.void')).toBeVisible()
})

test('scan barcode menambah produk tanpa dialog varian', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  const search = page.getByPlaceholder('Cari produk atau scan barcode')
  const cart = page.locator('aside[aria-label="Pesanan"]')

  await search.fill('8991002100059')
  await search.press('Enter')
  await expect(cart.getByText('Gula Pasir 1 kg')).toBeVisible()
  await expect(search).toHaveValue('')

  await search.fill('8991002100028')
  await search.press('Enter')
  await expect(cart.getByText('Beras Premium 5 kg — 10 kg')).toBeVisible()
  await expect(search).toHaveValue('')

  await expect(cart.getByText('2 item')).toBeVisible()
})
