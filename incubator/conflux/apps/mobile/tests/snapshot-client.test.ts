import { SNAPSHOT_SCHEMA_VERSION, type Snapshot } from "@conflux/core";
import { describe, expect, it } from "vitest";
import { parseEventInput, readCached, revalidate } from "../src/snapshot-client";

const snap = (v: number): Snapshot => ({
  schemaVersion: SNAPSHOT_SCHEMA_VERSION,
  contentVersion: v,
  generatedAt: new Date().toISOString(),
  event: {
    slug: "con",
    name: "Con",
    tagline: null,
    description: null,
    timezone: "Europe/Paris",
    startDate: "2027-03-13",
    endDate: "2027-03-14",
    venueName: null,
    venueAddress: null,
    accentColor: null,
    logoUrl: null,
    mapImageUrl: null,
    pushEnabled: true,
    showBadge: false,
  },
  rooms: [],
  tracks: [],
  speakers: [],
  sessions: [],
  exhibitors: [],
  announcements: [],
  changes: [],
});

function memStore() {
  const m = new Map<string, string>();
  return { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), m };
}

const respond = (status: number, body?: unknown) => (async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("snapshot client", () => {
  it("stores a fresh snapshot and sends the ETag next time", async () => {
    const store = memStore();
    expect(await revalidate("https://x", "con", null, store, respond(200, snap(3)))).toMatchObject({ kind: "updated" });
    expect((await readCached(store, "con"))?.contentVersion).toBe(3);
    let sent: string | undefined;
    const spy = (async (_u: string, init?: RequestInit) => {
      sent = (init?.headers as Record<string, string>)["if-none-match"];
      return new Response(null, { status: 304 });
    }) as unknown as typeof fetch;
    expect(await revalidate("https://x", "con", snap(3), store, spy)).toEqual({ kind: "unchanged" });
    expect(sent).toBe('"v3"');
  });

  it("keeps the cache when offline or when the server speaks a newer schema", async () => {
    const store = memStore();
    await revalidate("https://x", "con", null, store, respond(200, snap(1)));
    const down = (async () => {
      throw new TypeError("Network request failed");
    }) as unknown as typeof fetch;
    expect(await revalidate("https://x", "con", snap(1), store, down)).toEqual({ kind: "offline" });
    expect(await revalidate("https://x", "con", snap(1), store, respond(200, { ...snap(2), schemaVersion: 99 }))).toEqual({ kind: "incompatible" });
    expect((await readCached(store, "con"))?.contentVersion).toBe(1);
    expect(await revalidate("https://x", "gone", null, store, respond(404))).toEqual({ kind: "not_found" });
  });

  it("ignores a corrupted cache", async () => {
    const store = memStore();
    store.m.set("conflux:snapshot:con", "{broken");
    expect(await readCached(store, "con")).toBeNull();
  });

  it("accepts slugs, event URLs and deep links", () => {
    expect(parseEventInput("Mangafest-2027")).toBe("mangafest-2027");
    expect(parseEventInput("https://app.conflux.example/e/mangafest-2027?session=1")).toBe("mangafest-2027");
    expect(parseEventInput("conflux://e/mangafest-2027")).toBe("mangafest-2027");
    expect(parseEventInput("hello world")).toBeNull();
  });
});
