import { expect, test } from '@playwright/test'

test('harga bertingkat 3 = 100.000 diterapkan di keranjang dan struk', async ({ page }) => {
  await page.goto('/produk')
  await page.getByRole('button', { name: 'Tambah produk' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tambah produk' })
  await dialog.getByLabel('Nama produk').fill('Baju Tier')
  await dialog.getByLabel('Harga jual').fill('35000')
  await dialog.getByLabel('Stok awal').fill('10')
  await dialog.getByRole('button', { name: 'Tambah tier' }).click()
  await dialog.getByLabel('Qty minimum tier 1').fill('3')
  await dialog.getByLabel('Harga tier 1').fill('100000')
  await dialog.getByRole('button', { name: 'Tambah produk', exact: true }).click()
  await expect(page.getByText('Produk "Baju Tier" ditambahkan.')).toBeVisible()

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Kas awal').fill('50000')
  await page.getByRole('dialog').getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Baju Tier' }).click()
  const cart = page.locator('aside[aria-label="Pesanan"]')
  await expect(cart.getByText('3 = Rp 100.000')).toBeVisible()
  await cart.getByRole('button', { name: 'Tambah Baju Tier' }).click()
  await cart.getByRole('button', { name: 'Tambah Baju Tier' }).click()
  await expect(cart.getByText('Rp 100.000').first()).toBeVisible()

  await cart.getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await expect(payment.getByText('Rp 100.000').first()).toBeVisible()
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()

  const receipt = page.getByRole('dialog', { name: 'Struk' })
  await expect(receipt.getByText('Diskon item').first()).toBeVisible()
  await expect(receipt.getByText('Rp 100.000').first()).toBeVisible()
})

test('tier bisa dihapus di layar sempit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/produk')
  await page.getByRole('button', { name: 'Tambah produk' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tambah produk' })

  await dialog.getByRole('button', { name: 'Tambah tier' }).click()
  const remove = dialog.getByRole('button', { name: 'Hapus tier 1' })
  const box = await remove.boundingBox()
  expect(box).not.toBeNull()
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  await remove.click()
  await expect(dialog.getByLabel('Qty minimum tier 1')).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Tambah tier' }).click()
  await dialog.getByRole('button', { name: 'Tambah tier' }).click()
  await dialog.getByRole('button', { name: 'Hapus semua' }).click()
  await expect(dialog.getByLabel('Qty minimum tier 1')).toHaveCount(0)

  await dialog.getByLabel('Nama produk').fill('Produk Tanpa Tier')
  await dialog.getByLabel('Harga jual').fill('5000')
  await dialog.getByRole('button', { name: 'Tambah produk', exact: true }).click()
  await expect(page.getByText('Produk "Produk Tanpa Tier" ditambahkan.')).toBeVisible()
})
