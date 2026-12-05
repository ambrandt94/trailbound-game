/**
 * Versioned localStorage helper for dev panels. Panel settings only, never game
 * saves (those live in IndexedDB). A missing or broken store just means defaults.
 */
export function loadPersisted<T>(key: string, migrate: (saved: unknown) => T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key) ?? null;
    return migrate(raw === null ? undefined : (JSON.parse(raw) as unknown));
  } catch {
    return migrate(undefined);
  }
}

export function savePersisted(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full: the panel still works, it just forgets.
  }
}
