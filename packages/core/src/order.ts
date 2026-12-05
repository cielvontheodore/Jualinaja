export const ORDER_STATUSES = [
  'draft',
  'held',
  'awaiting_payment',
  'paid',
  'completed',
  'voided',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

/**
 * Transisi sesuai docs/functionalities.md §3.
 * `completed` final; refund dicatat sebagai dokumen terpisah.
 */
const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  draft: ['held', 'awaiting_payment', 'voided'],
  held: ['draft', 'voided'],
  awaiting_payment: ['draft', 'paid', 'voided'],
  paid: ['completed', 'voided'],
  completed: [],
  voided: [],
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Order cannot move from ${from} to ${to}`)
  }
}

export function transition<T extends { readonly status: OrderStatus }>(
  order: T,
  to: OrderStatus,
): T {
  assertTransition(order.status, to)
  return { ...order, status: to }
}

export function isFinal(status: OrderStatus): boolean {
  return status === 'completed' || status === 'voided'
}
