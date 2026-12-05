export interface ShiftCashInput {
  readonly openingFloat: number
  readonly cashSales: number
  readonly cashRefunds?: number
  readonly cashIn?: number
  readonly cashOut?: number
  readonly drops?: number
}

export interface ShiftCloseResult {
  readonly expectedCash: number
  readonly countedCash: number
  readonly difference: number
  readonly status: 'balanced' | 'over' | 'short'
}

function assertAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer, got ${value}`)
  }
}

/** Kas yang seharusnya ada di laci saat shift ditutup. */
export function expectedCash(input: ShiftCashInput): number {
  const values = [
    input.openingFloat,
    input.cashSales,
    input.cashRefunds ?? 0,
    input.cashIn ?? 0,
    input.cashOut ?? 0,
    input.drops ?? 0,
  ]
  const labels = ['openingFloat', 'cashSales', 'cashRefunds', 'cashIn', 'cashOut', 'drops']
  for (const [index, value] of values.entries()) {
    assertAmount(value, labels[index] ?? 'amount')
  }

  return (
    input.openingFloat +
    input.cashSales -
    (input.cashRefunds ?? 0) +
    (input.cashIn ?? 0) -
    (input.cashOut ?? 0) -
    (input.drops ?? 0)
  )
}

export function closeShift(expected: number, counted: number): ShiftCloseResult {
  assertAmount(expected, 'expected')
  assertAmount(counted, 'counted')

  const difference = counted - expected
  return {
    expectedCash: expected,
    countedCash: counted,
    difference,
    status: difference === 0 ? 'balanced' : difference > 0 ? 'over' : 'short',
  }
}
