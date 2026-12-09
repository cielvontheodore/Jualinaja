import { expect, test } from '@playwright/test'

test('tambah produk dengan barcode otomatis, label, dan scan di kasir', async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as Window & { __printCount?: number }
    window.print = () => {
      target.__printCount = (target.__printCount ?? 0) + 1
    }
  })

  await page.goto('/produk')
  await expect(page.getByRole('heading', { name: 'Produk' })).toBeVisible()
  await page.getByRole('button', { name: 'Tambah produk' }).click()

  const dialog = page.getByRole('dialog', { name: 'Tambah produk' })
  await dialog.getByLabel('Nama produk').fill('Baju Nevada')
  await dialog.getByLabel('Harga jual').fill('85000')
  await dialog.getByLabel('Harga modal').fill('55000')
  await dialog.getByLabel('SKU (opsional)').fill('NV-01')
  await dialog.getByLabel('Stok awal').fill('10')
  await dialog.getByTitle('Buat barcode EAN-13 otomatis').click()

  const barcode = await dialog.getByLabel('Barcode (opsional)').inputValue()
  expect(barcode).toMatch(/^\d{13}$/)

  await dialog.getByRole('button', { name: 'Tambah produk' }).click()
  await expect(page.getByText('Produk "Baju Nevada" ditambahkan.')).toBeVisible()

  const row = page.getByRole('row').filter({ hasText: 'Baju Nevada' })
  await expect(row).toContainText('Rp 85.000')
  await expect(row).toContainText('10 pcs')
  await expect(row).toContainText(barcode)

  await page.getByRole('button', { name: 'Label Baju Nevada' }).click()
  const label = page.getByRole('dialog', { name: 'Label barcode' })
  await expect(label.getByLabel(`Barcode ${barcode}`)).toBeVisible()
  await label.getByRole('button', { name: 'Cetak label' }).click()
  await expect
    .poll(() =>
      page.evaluate(() => (window as Window & { __printCount?: number }).__printCount ?? 0),
    )
    .toBe(1)
  await label.getByRole('button', { name: 'Tutup' }).nth(1).click()

  await page.getByRole('link', { name: 'Kasir' }).first().click()
  const search = page.getByPlaceholder('Cari produk atau scan barcode')
  await search.fill(barcode)
  await search.press('Enter')
  await expect(page.locator('aside[aria-label="Pesanan"]').getByText('Baju Nevada')).toBeVisible()
})

test('impor produk dari CSV', async ({ page }) => {
  await page.goto('/produk')
  await page.getByRole('button', { name: 'Impor CSV' }).click()
  const dialog = page.getByRole('dialog', { name: 'Impor produk CSV' })
  await dialog.getByLabel('File CSV produk').setInputFiles({
    name: 'produk.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'nama,sku,barcode,satuan,harga_jual,harga_modal,stok,kategori\nBaju CSV,CSV-1,2008888888886,pcs,99000,60000,7,\n',
    ),
  })
  await expect(dialog.getByText('1 siap diimpor')).toBeVisible()
  await dialog.getByRole('button', { name: 'Impor 1 produk' }).click()
  await expect(page.getByText('1 produk diimpor.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Baju CSV' })).toContainText('Rp 99.000')
})
test('edit harga dan nonaktifkan produk', async ({ page }) => {
  await page.goto('/produk')

  await page.getByRole('button', { name: 'Edit Gula Pasir 1 kg' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit produk' })
  await edit.getByLabel('Harga jual').fill('18000')
  await edit.getByRole('button', { name: 'Simpan perubahan' }).click()
  await expect(page.getByText('Produk "Gula Pasir 1 kg" diperbarui.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Gula Pasir 1 kg' })).toContainText(
    'Rp 18.000',
  )

  await page.getByRole('button', { name: 'Nonaktifkan Gula Pasir 1 kg' }).click()
  const archive = page.getByRole('dialog', { name: 'Nonaktifkan produk' })
  await archive.getByRole('button', { name: 'Nonaktifkan' }).click()
  await expect(page.getByText('Produk "Gula Pasir 1 kg" dinonaktifkan.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Gula Pasir 1 kg' })).toHaveCount(0)
})
