import { createJSONStorage, StateStorage } from 'zustand/middleware';

const pendingWrites = new Map<string, string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersRegistered = false;

function flushPendingWrites(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    pendingWrites.clear();
    return;
  }
  for (const [key, value] of pendingWrites.entries()) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota / private-browsing storage write errors.
    }
  }
  pendingWrites.clear();
}

function scheduleFlush(): void {
  if (typeof window === 'undefined') return;
  if (!listenersRegistered) {
    listenersRegistered = true;
    window.addEventListener('pagehide', flushPendingWrites);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushPendingWrites();
        }
      });
    }
  }
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(flushPendingWrites, { timeout: 400 });
    } else {
      flushPendingWrites();
    }
  }, 180);
}

const rawDebouncedStorage: StateStorage = {
  getItem: (name) => {
    if (pendingWrites.has(name)) {
      return pendingWrites.get(name) ?? null;
    }
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return null;
    }
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    pendingWrites.set(name, value);
    scheduleFlush();
  },
  removeItem: (name) => {
    pendingWrites.delete(name);
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    try {
      window.localStorage.removeItem(name);
    } catch {
      // Ignore storage access errors.
    }
  },
};

/** Debounced JSON storage for Zustand persist so UI toggles never block on localStorage writes. */
export function createDebouncedJsonStorage<T>() {
  return createJSONStorage<T>(() => rawDebouncedStorage);
}
