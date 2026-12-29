import { useSyncExternalStore } from 'react'

/** A value that components can watch. */
export class Store<T> {
  private readonly watchers = new Set<() => void>()
  constructor(private value: T) {}
  get = () => this.value
  set = (value: T) => { if (!Object.is(value, this.value)) { this.value = value; for (const w of [...this.watchers]) w() } }
  subscribe = (watcher: () => void) => { this.watchers.add(watcher); return () => { this.watchers.delete(watcher) } }
}
export const useStore = <T,>(store: Store<T>) => useSyncExternalStore(store.subscribe, store.get)
