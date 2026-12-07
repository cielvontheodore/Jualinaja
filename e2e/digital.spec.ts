import { expect, test } from '@playwright/test'

test('scan kamera dapat memakai barcode manual', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('20 produk dari database lokal')).toBeVisible()

  await page.getByRole('button', { name: 'Scan pakai kamera' }).click()
  const scanner = page.getByRole('dialog', { name: 'Scan barcode' })
  await expect(scanner).toBeVisible()

  await scanner.getByLabel('Barcode manual').fill('8991002100059')
  await scanner.getByRole('button', { name: 'Cari' }).click()

  await expect(scanner).toBeHidden()
  await expect(
    page.locator('aside[aria-label="Pesanan"]').getByText('Gula Pasir 1 kg'),
  ).toBeVisible()
})

test('struk digital punya tautan WhatsApp dan tombol simpan PDF', async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as Window & { __printCount?: number }
    window.print = () => {
      target.__printCount = (target.__printCount ?? 0) + 1
    }
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Buka shift', exact: true }).click()
  const openShift = page.getByRole('dialog')
  await openShift.getByLabel('Kas awal').fill('50000')
  await openShift.getByRole('button', { name: 'Buka shift' }).click()

  const grid = page.locator('section[aria-label="Katalog produk"] button.group')
  await grid.filter({ hasText: 'Indomie Goreng' }).click()
  await page.locator('aside[aria-label="Pesanan"]').getByRole('button', { name: /Bayar/ }).click()
  const payment = page.getByRole('dialog')
  await payment.getByRole('button', { name: 'Uang pas' }).click()
  await payment.getByRole('button', { name: 'Konfirmasi bayar' }).click()

  const receipt = page.getByRole('dialog', { name: 'Struk' })
  const whatsapp = receipt.getByRole('link', { name: 'WhatsApp' })
  const href = await whatsapp.getAttribute('href')
  expect(href).not.toBeNull()
  expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/)

  const text = decodeURIComponent((href ?? '').split('?text=')[1] ?? '')
  expect(text).toContain('Toko Contoh')
  expect(text).toContain('Indomie Goreng')
  expect(text).toContain('TOTAL')

  await receipt.getByRole('button', { name: 'Simpan PDF' }).click()
  await expect
    .poll(() =>
      page.evaluate(() => (window as Window & { __printCount?: number }).__printCount ?? 0),
    )
    .toBe(1)
})
