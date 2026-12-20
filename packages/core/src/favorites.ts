/**
 * Favorites live on the device. This module holds the storage-agnostic logic shared by the
 * PWA (localStorage) and the mobile app (AsyncStorage).
 */

export interface KeyValueStore {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
}

const key = (eventSlug: string) => `conflux:favorites:${eventSlug}`;

export async function loadFavorites(store: KeyValueStore, eventSlug: string): Promise<Set<string>> {
  try {
    const raw = await store.getItem(key(eventSlug));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export async function saveFavorites(store: KeyValueStore, eventSlug: string, ids: Set<string>): Promise<void> {
  await store.setItem(key(eventSlug), JSON.stringify([...ids].sort()));
}

export function toggleFavorite(ids: Set<string>, sessionId: string): Set<string> {
  const next = new Set(ids);
  if (next.has(sessionId)) next.delete(sessionId);
  else next.add(sessionId);
  return next;
}

/** Drop favorites pointing to sessions that no longer exist in the snapshot. */
export function pruneFavorites(ids: Set<string>, existingSessionIds: Iterable<string>): Set<string> {
  const existing = new Set(existingSessionIds);
  return new Set([...ids].filter((id) => existing.has(id)));
}
