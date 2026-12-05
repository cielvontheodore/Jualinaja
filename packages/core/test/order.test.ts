import { describe, expect, it } from 'vitest'
import { assertTransition, canTransition, isFinal, transition } from '../src/order.ts'

describe('order state machine', () => {
  it('follows the documented happy path', () => {
    let order = { status: 'draft' as const }
    order = transition(order, 'awaiting_payment')
    order = transition(order, 'paid')
    order = transition(order, 'completed')
    expect(order.status).toBe('completed')
    expect(isFinal(order.status)).toBe(true)
  })

  it('allows hold and recall', () => {
    const held = transition({ status: 'draft' as const }, 'held')
    expect(transition(held, 'draft').status).toBe('draft')
  })

  it('allows cancelling a payment back to draft', () => {
    expect(canTransition('awaiting_payment', 'draft')).toBe(true)
  })

  it('rejects invalid transitions', () => {
    expect(canTransition('completed', 'voided')).toBe(false)
    expect(canTransition('voided', 'draft')).toBe(false)
    expect(canTransition('held', 'paid')).toBe(false)
    expect(() => assertTransition('completed', 'draft')).toThrow()
  })

  it('voids only before completion', () => {
    expect(canTransition('draft', 'voided')).toBe(true)
    expect(canTransition('held', 'voided')).toBe(true)
    expect(canTransition('awaiting_payment', 'voided')).toBe(true)
    expect(canTransition('paid', 'voided')).toBe(true)
  })
})
