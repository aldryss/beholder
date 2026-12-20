import { snapshotSchema, type KeyValueStore, type Snapshot } from "@conflux/core";

/**
 * Offline-first snapshot loading, independent of React Native (tested under Node).
 * 1. Return the cached snapshot immediately if there is one.
 * 2. Revalidate with If-None-Match; 304 keeps the cache, 200 replaces it.
 */
export const cacheKey = (slug: string) => `conflux:snapshot:${slug}`;

export async function readCached(store: KeyValueStore, slug: string): Promise<Snapshot | null> {
  try {
    const raw = await store.getItem(cacheKey(slug));
    if (!raw) return null;
    const parsed = snapshotSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type FetchResult =
  | { kind: "updated"; snapshot: Snapshot }
  | { kind: "unchanged" }
  | { kind: "not_found" }
  | { kind: "offline" }
  | { kind: "incompatible" };

export async function revalidate(
  baseUrl: string,
  slug: string,
  current: Snapshot | null,
  store: KeyValueStore,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchResult> {
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl}/api/public/events/${encodeURIComponent(slug)}`, {
      headers: current ? { "if-none-match": `"v${current.contentVersion}"` } : {},
    });
  } catch {
    return { kind: "offline" };
  }
  if (res.status === 304) return { kind: "unchanged" };
  if (res.status === 404) return { kind: "not_found" };
  if (!res.ok) return { kind: "offline" };
  const parsed = snapshotSchema.safeParse(await res.json());
  // A newer server schema the app does not understand: keep the cached programme, ask to update the app.
  if (!parsed.success) return { kind: "incompatible" };
  await store.setItem(cacheKey(slug), JSON.stringify(parsed.data));
  return { kind: "updated", snapshot: parsed.data };
}

/** Normalise what attendees type or scan: a slug, an event URL or a deep link. */
export function parseEventInput(input: string): string | null {
  const t = input.trim();
  const m = /\/e\/([a-z0-9-]+)/i.exec(t) ?? /^([a-z0-9-]{2,60})$/i.exec(t);
  return m ? m[1]!.toLowerCase() : null;
}
