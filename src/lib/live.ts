import { useSyncExternalStore } from 'react';
import type { Answer } from './db';

/** The parts of an answer that change while it is being written. */
export type Progress = Pick<Answer, 'text' | 'reasoning' | 'steps' | 'sources' | 'suggestions' | 'notes'> & {
  /** What is happening before the model starts, such as uploading documents. */
  waiting?: string;
};

/** Answers being written right now. Kept in memory so streaming doesn't hammer the database. */
const live = new Map<string, Progress>();
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const emit = () => listeners.forEach((fn) => fn());

export function setLive(id: string, value: Progress | null) {
  if (value) live.set(id, value);
  else live.delete(id);
  emit();
}

export const getLive = (id: string) => live.get(id);
export const isLive = (id: string) => live.has(id);
export const useLive = (id: string) => useSyncExternalStore(subscribe, () => live.get(id));
export const useAnyLive = (ids: string[]) => useSyncExternalStore(subscribe, () => ids.some((id) => live.has(id)));
