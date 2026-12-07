import { formatDateTime, formatQty, formatRupiah, normalizePrintableText } from './format.ts'
import {
  type PaperWidth,
  paperWidthChars,
  type ReceiptDocument,
  type ReceiptLine,
} from './receipt.ts'

function wrapText(text: string, width: number): string[] {
  const normalized = normalizePrintableText(text).replace(/\s+/g, ' ').trim()
  if (normalized.length === 0) return ['']

  const words = normalized.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    if (word.length > width) {
      if (current.length > 0) lines.push(current)
      let rest = word
      while (rest.length > width) {
        lines.push(rest.slice(0, width))
        rest = rest.slice(width)
      }
      current = rest
      continue
    }

    const candidate = current.length === 0 ? word : `${current} ${word}`
    if (candidate.length <= width) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }

  if (current.length > 0) lines.push(current)
  return lines.length > 0 ? lines : ['']
}

function alignText(text: string, width: number, align: ReceiptLine['align']): string {
  if (text.length >= width) return text
  if (align === 'right') return text.padStart(width, ' ')
  if (align === 'center') {
    const left = Math.floor((width - text.length) / 2)
    return `${' '.repeat(left)}${text}`
  }
  return text
}

function pushWrapped(
  lines: ReceiptLine[],
  text: string,
  width: number,
  align: ReceiptLine['align'] = 'left',
  bold = false,
): void {
  for (const line of wrapText(text, width)) {
    lines.push({ text: line, align, bold })
  }
}

function row(left: string, right: string, width: number): ReceiptLine[] {
  const gap = width - left.length - right.length
  if (gap >= 1) {
    return [{ text: `${left}${' '.repeat(gap)}${right}` }]
  }
  return [{ text: left }, { text: right, align: 'right' }]
}

function pushRow(lines: ReceiptLine[], left: string, right: string, width: number): void {
  lines.push(...row(left, right, width))
}

function hasNonZero(...values: readonly number[]): boolean {
  return values.some((value) => value !== 0)
}

export function renderReceiptLines(doc: ReceiptDocument, paper: PaperWidth): ReceiptLine[] {
  const width = paperWidthChars(paper)
  const lines: ReceiptLine[] = []
  const rule = '-'.repeat(width)

  pushWrapped(lines, doc.store.name, width, 'center', true)
  if (doc.store.address) pushWrapped(lines, doc.store.address, width, 'center')
  if (doc.store.phone) pushWrapped(lines, doc.store.phone, width, 'center')

  if (doc.copyLabel) {
    lines.push({ text: '' })
    pushWrapped(lines, doc.copyLabel, width, 'center', true)
  }

  if (doc.status === 'voided') {
    lines.push({ text: '' })
    pushWrapped(lines, '*** TRANSAKSI DIBATALKAN ***', width, 'center', true)
  } else if (doc.status === 'refund') {
    lines.push({ text: '' })
    pushWrapped(lines, '*** REFUND ***', width, 'center', true)
  }

  lines.push({ text: rule })

  pushRow(lines, 'No. struk', doc.meta.number, width)
  pushRow(
    lines,
    'Waktu',
    formatDateTime(doc.meta.createdAt, doc.meta.timeZone ?? 'Asia/Jakarta'),
    width,
  )
  pushRow(lines, 'Kasir', doc.meta.cashier, width)
  if (doc.meta.device) pushRow(lines, 'Perangkat', doc.meta.device, width)

  lines.push({ text: rule })

  for (const item of doc.items) {
    pushWrapped(lines, item.name, width)
    pushRow(
      lines,
      `${formatQty(item.qty)} x ${formatRupiah(item.unitPrice)}`,
      formatRupiah(item.lineSubtotal),
      width,
    )
    if (item.discountAmount && item.discountAmount > 0) {
      pushRow(lines, 'Diskon item', `-${formatRupiah(item.discountAmount)}`, width)
    }
    if (item.note) {
      pushWrapped(lines, `* ${item.note}`, width)
    }
    lines.push({ text: '' })
  }

  lines.push({ text: rule })

  pushRow(lines, 'Subtotal', formatRupiah(doc.totals.subtotal), width)
  if (doc.totals.itemDiscountTotal > 0) {
    pushRow(lines, 'Diskon item', `-${formatRupiah(doc.totals.itemDiscountTotal)}`, width)
  }
  if (doc.totals.orderDiscountTotal > 0) {
    pushRow(lines, 'Diskon pesanan', `-${formatRupiah(doc.totals.orderDiscountTotal)}`, width)
  }
  if (doc.totals.taxTotal > 0) {
    pushRow(lines, 'Pajak', formatRupiah(doc.totals.taxTotal), width)
  }
  if (doc.totals.serviceCharge > 0) {
    pushRow(lines, 'Layanan', formatRupiah(doc.totals.serviceCharge), width)
  }
  if (hasNonZero(doc.totals.rounding)) {
    pushRow(lines, 'Pembulatan', formatRupiah(doc.totals.rounding), width)
  }

  lines.push({ text: rule })
  pushRow(lines, 'TOTAL', formatRupiah(doc.totals.total), width)
  const totalIndex = lines.length - 1
  const totalLine = lines[totalIndex]
  if (totalLine) lines[totalIndex] = { ...totalLine, bold: true }

  lines.push({ text: rule })

  for (const payment of doc.payments) {
    pushRow(lines, payment.method, formatRupiah(payment.tendered), width)
    if (payment.reference) {
      pushWrapped(lines, `Ref: ${payment.reference}`, width)
    }
  }
  if (doc.changeDue > 0) {
    pushRow(lines, 'Kembalian', formatRupiah(doc.changeDue), width)
    const changeIndex = lines.length - 1
    const changeLine = lines[changeIndex]
    if (changeLine) lines[changeIndex] = { ...changeLine, bold: true }
  }

  lines.push({ text: rule })

  const footer = doc.footer && doc.footer.length > 0 ? doc.footer : ['Terima kasih']
  for (const text of footer) {
    pushWrapped(lines, text, width, 'center')
  }

  return lines
}

/** Teks struk yang sudah dipadankan per baris; dipakai untuk snapshot dan debugging. */
export function renderReceiptText(doc: ReceiptDocument, paper: PaperWidth): string {
  const width = paperWidthChars(paper)
  return renderReceiptLines(doc, paper)
    .map((line) => alignText(line.text, width, line.align))
    .join('\n')
}
