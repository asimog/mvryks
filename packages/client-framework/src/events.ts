export type EventListener<TEvent> = (event: TEvent) => void

export interface EventBus<TEvent> {
  readonly subscribe: (listener: EventListener<TEvent>) => () => void
  readonly emit: (event: TEvent) => void
  readonly clear: () => void
}

export function createEventBus<TEvent>(): EventBus<TEvent> {
  const listeners = new Set<EventListener<TEvent>>()

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    emit: (event) => {
      for (const listener of listeners) {
        listener(event)
      }
    },
    clear: () => {
      listeners.clear()
    }
  }
}
