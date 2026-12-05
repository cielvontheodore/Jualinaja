const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const plainNumber = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 3,
})

/** Semua nominal di aplikasi adalah integer rupiah; format hanya untuk tampilan. */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount)
}

export function formatQty(qty: number): string {
  return plainNumber.format(qty)
}
