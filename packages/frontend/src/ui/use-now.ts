import { useSyncExternalStore } from 'react';

const MINUTE = 60_000;
const listeners = new Set<() => void>();
let current = Date.now();
let timer = 0;

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    current = Date.now();
    timer = window.setInterval(() => {
      current = Date.now();
      listeners.forEach((tell) => tell());
    }, MINUTE);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.clearInterval(timer);
  };
}

/** The time, moving once a minute, so "4 min ago" stays true on an open page. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => current);
}
