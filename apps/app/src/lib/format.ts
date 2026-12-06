const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const plainNumber = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 3,
})

const time = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
})

const dateTime = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
})

/** Semua nominal di aplikasi adalah integer rupiah; format hanya untuk tampilan. */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount)
}

export function formatQty(qty: number): string {
  return plainNumber.format(qty)
}

export function formatTime(epochMs: number): string {
  return time.format(new Date(epochMs))
}

export function formatDateTime(epochMs: number): string {
  return dateTime.format(new Date(epochMs))
}
