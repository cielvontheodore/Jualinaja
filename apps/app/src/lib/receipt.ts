import type { OrderDetail } from '@jualinaja/db'
import type { ReceiptDocument, ReceiptStatus } from '@jualinaja/printing'
import { formatRupiah } from './format'
import { SESSION } from './session'

const METHOD_LABEL: Readonly<Record<string, string>> = {
  cash: 'Tunai',
  qris: 'QRIS',
  card: 'Kartu',
  transfer: 'Transfer',
  ewallet: 'E-wallet',
  other: 'Lainnya',
}

function receiptStatus(order: OrderDetail): ReceiptStatus {
  if (order.status === 'voided') return 'voided'
  if (order.refundTotal > 0 && order.refundTotal >= order.total) return 'refund'
  return 'normal'
}

function receiptFooter(order: OrderDetail): readonly string[] {
  if (order.refundTotal > 0 && order.refundTotal < order.total) {
    return [`Refund sebagian: ${formatRupiah(order.refundTotal)}`, 'Terima kasih']
  }
  return ['Terima kasih', 'Barang yang sudah dibeli tidak dapat ditukar tanpa struk.']
}

export function toReceiptDocument(order: OrderDetail): ReceiptDocument {
  return {
    store: {
      name: SESSION.outletName,
      address: SESSION.outletAddress,
    },
    meta: {
      number: order.number,
      createdAt: order.clientCreatedAt,
      cashier: SESSION.cashierName,
      device: SESSION.deviceCode,
      timeZone: SESSION.timeZone,
    },
    items: order.items.map((item) => ({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineSubtotal: item.lineSubtotal,
      discountAmount: item.discountAmount,
      note: item.note,
    })),
    totals: {
      subtotal: order.subtotal,
      itemDiscountTotal: order.itemDiscountTotal,
      orderDiscountTotal: order.orderDiscountTotal,
      taxTotal: order.taxTotal,
      serviceCharge: order.serviceCharge,
      rounding: order.rounding,
      total: order.total,
    },
    payments: order.payments.map((payment) => ({
      id: payment.id,
      method: METHOD_LABEL[payment.method] ?? payment.method,
      tendered: payment.tendered,
      reference: payment.providerRef,
    })),
    changeDue: order.changeDue,
    status: receiptStatus(order),
    footer: receiptFooter(order),
  }
}
