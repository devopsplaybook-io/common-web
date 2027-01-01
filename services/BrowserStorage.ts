function storage(): Storage | null {
  // Require a browser document before touching storage: Node 22+ can expose a
  // global `localStorage` (--experimental-webstorage, Node 25/26
  // --localstorage-file) that must never be shared across SSR requests.
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    // Access itself throws in sandboxed iframes and with blocked storage.
    return null;
  }
}

// Every call tolerates missing or blocked storage: reads fall back to `null`
// and writes are skipped, so SSR and privacy modes never crash.
export const BrowserStorage = {
  get(key: string): string | null {
    const store = storage();
    if (!store) return null;
    try {
      return store.getItem(key);
    } catch {
      return null;
    }
  },

  set(key: string, value: string): void {
    const store = storage();
    if (!store) return;
    try {
      store.setItem(key, value);
    } catch {
      // Quota exceeded or storage blocked after the initial access.
    }
  },

  remove(key: string): void {
    const store = storage();
    if (!store) return;
    try {
      store.removeItem(key);
    } catch {
      // Storage blocked after the initial access.
    }
  },
};
