// A result that the server keeps while its stamp stays the same. A stamp
// changes with the data that the result comes from, for example a file or the
// dataset. The first caller makes the result, and later callers with the same
// stamp share its promise. The helper drops a failed result, because the next
// call can succeed, for example when Astia comes back.

// The helper keeps one result for each key. `forget` drops a result, for
// example after a write that the stamp can miss.
export function keyedByStamp<K, T>() {
  const kept = new Map<K, { stamp: string; value: Promise<T> }>();
  return {
    async get(key: K, stamp: string, make: () => Promise<T>) {
      let hit = kept.get(key);
      if (hit?.stamp !== stamp) {
        const entry = { stamp, value: make() };
        kept.set(key, entry);
        // A later result can replace the entry before this one fails.
        entry.value.catch(() => {
          if (kept.get(key) === entry) kept.delete(key);
        });
        hit = entry;
      }
      return await hit.value;
    },
    forget(key: K) {
      kept.delete(key);
    }
  };
}

// The helper keeps one result.
export function byStamp<T>() {
  const one = keyedByStamp<null, T>();
  return {
    get: async (stamp: string, make: () => Promise<T>) =>
      await one.get(null, stamp, make),
    forget: () => {
      one.forget(null);
    }
  };
}
