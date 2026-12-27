const startedAt = Date.now()

interface MetricsState {
  pushRequests: number
  mutationsReceived: number
  mutationsApplied: number
  mutationsDuplicate: number
  mutationsRejected: number
  conflicts: number
  pullRequests: number
  changesServed: number
  streamConnections: number
  activeStreamConnections: number
  streamEventsSent: number
}

const state: MetricsState = {
  pushRequests: 0,
  mutationsReceived: 0,
  mutationsApplied: 0,
  mutationsDuplicate: 0,
  mutationsRejected: 0,
  conflicts: 0,
  pullRequests: 0,
  changesServed: 0,
  streamConnections: 0,
  activeStreamConnections: 0,
  streamEventsSent: 0,
}

export function recordPush(batchSize: number): void {
  state.pushRequests += 1
  state.mutationsReceived += batchSize
}

export function recordMutationOutcome(
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected' | 'unsupported',
): void {
  if (status === 'applied') state.mutationsApplied += 1
  else if (status === 'duplicate') state.mutationsDuplicate += 1
  else if (status === 'conflict') {
    state.conflicts += 1
    state.mutationsRejected += 1
  } else state.mutationsRejected += 1
}

export function recordPull(served: number): void {
  state.pullRequests += 1
  state.changesServed += served
}

export function recordStreamOpen(): void {
  state.streamConnections += 1
  state.activeStreamConnections += 1
}

export function recordStreamClose(): void {
  state.activeStreamConnections = Math.max(0, state.activeStreamConnections - 1)
}

export function recordStreamEvent(): void {
  state.streamEventsSent += 1
}

export function getMetrics(): Record<string, number> {
  return {
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1_000),
    ...state,
  }
}
