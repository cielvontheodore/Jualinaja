/** Semua nominal uang adalah integer rupiah. Tidak ada float di jalur uang. */
export type Rupiah = number

export function assertRupiah(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer in rupiah, got ${value}`)
  }
  if (value < 0) {
    throw new Error(`${label} must not be negative, got ${value}`)
  }
}

/** Pembulatan half-up, simetris untuk nilai negatif. */
export function roundHalfUp(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Cannot round non-finite value: ${value}`)
  }
  return value >= 0 ? Math.floor(value + 0.5) : Math.ceil(value - 0.5)
}

/** Persentase dalam basis point: 1100 = 11%. */
export function percentOf(amount: number, bps: number): number {
  return roundHalfUp((amount * bps) / 10_000)
}

/** Bulatkan ke kelipatan terdekat, misalnya 100 atau 500. */
export function roundToNearest(amount: number, step: number): number {
  if (!Number.isSafeInteger(step) || step < 0) {
    throw new Error(`rounding step must be a non-negative integer, got ${step}`)
  }
  if (step === 0) return amount
  return roundHalfUp(amount / step) * step
}

/**
 * Bagi `amount` ke beberapa bagian proporsional terhadap `weights`.
 * Memakai largest remainder agar jumlah bagian selalu sama persis dengan amount.
 */
export function allocate(amount: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(amount)) {
    throw new Error(`amount to allocate must be an integer, got ${amount}`)
  }
  if (weights.length === 0) {
    if (amount !== 0) throw new Error('Cannot allocate a non-zero amount with no weights')
    return []
  }
  for (const weight of weights) {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new Error(`weights must be finite and non-negative, got ${weight}`)
    }
  }

  const sign = amount < 0 ? -1 : 1
  const absolute = Math.abs(amount)
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)

  if (totalWeight === 0) {
    if (absolute !== 0) throw new Error('Cannot allocate a non-zero amount across zero weights')
    return weights.map(() => 0)
  }

  const shares = weights.map((weight) => Math.floor((absolute * weight) / totalWeight))
  let remainder = absolute - shares.reduce((sum, share) => sum + share, 0)

  const byFraction = weights
    .map((weight, index) => ({
      index,
      fraction: (absolute * weight) / totalWeight - Math.floor((absolute * weight) / totalWeight),
    }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index)

  for (const { index } of byFraction) {
    if (remainder === 0) break
    shares[index] = (shares[index] ?? 0) + 1
    remainder -= 1
  }

  return shares.map((share) => share * sign)
}
