import { useRef, useSyncExternalStore } from "react"

export type StoreListener = () => void

export interface Store<TState> {
  readonly getSnapshot: () => TState
  readonly setState: (updater: TState | ((prev: TState) => TState)) => void
  readonly subscribe: (listener: StoreListener) => () => void
  readonly reset: () => void
}

/**
 * Single-writer external store compatible with React `useSyncExternalStore`.
 */
export function createStore<TState>(initialState: TState): Store<TState> {
  let state = initialState
  const listeners = new Set<StoreListener>()

  const getSnapshot = () => state

  const setState = (updater: TState | ((prev: TState) => TState)) => {
    const next = typeof updater === "function" ? (updater as (prev: TState) => TState)(state) : updater
    if (Object.is(next, state)) return
    state = next
    for (const listener of listeners) {
      listener()
    }
  }

  const subscribe = (listener: StoreListener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const reset = () => {
    setState(initialState)
  }

  return { getSnapshot, setState, subscribe, reset }
}

export function useStore<TState>(store: Store<TState>): TState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

export function useStoreSelector<TState, TSelected>(
  store: Store<TState>,
  selector: (state: TState) => TSelected
): TSelected {
  const cacheRef = useRef<{
    readonly hasValue: boolean
    readonly store?: Store<TState>
    readonly state?: TState
    readonly selected?: TSelected
  }>({
    hasValue: false
  })

  const getSelected = (): TSelected => {
    const current = store.getSnapshot()
    if (
      cacheRef.current.hasValue &&
      Object.is(cacheRef.current.store, store) &&
      Object.is(cacheRef.current.state, current)
    ) {
      return cacheRef.current.selected as TSelected
    }
    const selected = selector(current)
    cacheRef.current = { hasValue: true, store, state: current, selected }
    return selected
  }

  return useSyncExternalStore(store.subscribe, getSelected, getSelected)
}
