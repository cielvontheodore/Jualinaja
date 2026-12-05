export type DbEvent =
  | 'products.changed'
  | 'categories.changed'
  | 'orders.changed'
  | 'shifts.changed'
  | 'outbox.changed'

export type DbEventListener = (event: DbEvent) => void

/** Event bus lokal; UI menginvalidasi query TanStack setelah mutasi commit. */
export class EventBus {
  readonly #listeners = new Set<DbEventListener>()

  subscribe(listener: DbEventListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  emit(event: DbEvent): void {
    for (const listener of this.#listeners) listener(event)
  }
}
