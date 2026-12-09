export type SyncErrorCode =
  | 'VALIDATION'
  | 'CONFLICT'
  | 'DUPLICATE_NUMBER'
  | 'STATE'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'UNSUPPORTED'

export class SyncCommandError extends Error {
  readonly code: SyncErrorCode
  readonly data?: Record<string, unknown>

  constructor(code: SyncErrorCode, message: string, data?: Record<string, unknown>) {
    super(message)
    this.name = 'SyncCommandError'
    this.code = code
    this.data = data
  }
}
