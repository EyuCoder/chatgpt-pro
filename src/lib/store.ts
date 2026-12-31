import { useSyncExternalStore } from 'react';

/** A minimal observable value that React components can subscribe to. */
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const get = () => value;
  const set = (next: T) => {
    value = next;
    listeners.forEach((fn) => fn());
  };
  return { get, set, subscribe, use: () => useSyncExternalStore(subscribe, get) };
}

export function readJSON<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
