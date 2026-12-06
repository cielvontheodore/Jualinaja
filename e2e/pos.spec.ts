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
