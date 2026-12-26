interface CacheEntry {
  expiresAt: number;
  // Stores either the resolved value or the in-flight promise (stampede protection).
  value: unknown;
}

const store = new Map<string, CacheEntry>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<{ value: T; hit: boolean }> {
  const existing = store.get(key);
  if (existing && existing.expiresAt > Date.now()) {
    return { value: (await existing.value) as T, hit: true };
  }

  const inFlight = loader();
  store.set(key, { expiresAt: Date.now() + ttlMs, value: inFlight });
  try {
    const value = await inFlight;
    store.set(key, { expiresAt: Date.now() + ttlMs, value });
    return { value, hit: false };
  } catch (error) {
    if (store.get(key)?.value === inFlight) store.delete(key);
    throw error;
  }
}

export function invalidateCache(prefix: string) {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export function clearCache() {
  store.clear();
}
