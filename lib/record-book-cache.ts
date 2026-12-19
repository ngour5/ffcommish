// Keep large derived leaderboards in a small process-local cache. Filters and
// pagination run after this cache, so they can share the same calculation.
export function createRecordBookCache<T>() {
  const maxEntries = 4;
  const ttlMs = 60_000;
  const entries = new Map<string, { promise: Promise<T>; expiresAt: number }>();

  return function get(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    for (const [entryKey, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(entryKey);
    }

    const cached = entries.get(key);
    if (cached) {
      entries.delete(key);
      entries.set(key, cached);
      return cached.promise;
    }

    if (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }

    const promise = Promise.resolve().then(load);
    const entry = { promise, expiresAt: Infinity };
    entries.set(key, entry);
    void promise.then(
      () => { entry.expiresAt = Date.now() + ttlMs; },
      () => { if (entries.get(key) === entry) entries.delete(key); },
    );
    return promise;
  };
}
