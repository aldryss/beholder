import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { hydrateSessions, loadFavorites, pruneFavorites, saveFavorites, toggleFavorite, type Snapshot } from "@conflux/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { API_BASE_URL } from "./config";
import { getPushToken } from "./push";
import { readCached, revalidate } from "./snapshot-client";

const REFRESH_MS = 5 * 60_000;

type Status = "loading" | "ready" | "not_found" | "offline_empty";

interface EventState {
  status: Status;
  snapshot: Snapshot | null;
  sessions: ReturnType<typeof hydrateSessions>;
  favorites: Set<string>;
  offline: boolean;
  needsAppUpdate: boolean;
  toggle(sessionId: string): void;
  refresh(): Promise<void>;
}

const Ctx = createContext<EventState | null>(null);

export function useEvent(): EventState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useEvent must be used inside <EventProvider>");
  return v;
}

async function deviceId(): Promise<string> {
  const k = "conflux:device";
  let id = await AsyncStorage.getItem(k);
  if (!id) {
    id = Crypto.randomUUID();
    await AsyncStorage.setItem(k, id);
  }
  return id;
}

export function EventProvider({ slug, children }: { slug: string; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [offline, setOffline] = useState(false);
  const [needsAppUpdate, setNeedsAppUpdate] = useState(false);
  const pushToken = useRef<string | null>(null);
  const askedPush = useRef(false);
  const ready = useRef(false);
  const current = useRef<Snapshot | null>(null);

  const refresh = useCallback(async () => {
    const r = await revalidate(API_BASE_URL, slug, current.current, AsyncStorage);
    setOffline(r.kind === "offline");
    setNeedsAppUpdate(r.kind === "incompatible");
    if (r.kind === "updated") {
      current.current = r.snapshot;
      setSnapshot(r.snapshot);
      setStatus("ready");
    } else if (r.kind === "not_found") setStatus("not_found");
    else if (!current.current) setStatus("offline_empty");
  }, [slug]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [cached, favs] = await Promise.all([readCached(AsyncStorage, slug), loadFavorites(AsyncStorage, slug)]);
      if (!alive) return;
      setFavorites(favs);
      ready.current = true;
      if (cached) {
        current.current = cached;
        setSnapshot(cached);
        setStatus("ready");
      }
      await refresh();
    })();
    const interval = setInterval(refresh, REFRESH_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && void refresh());
    return () => {
      alive = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [slug, refresh]);

  // Persist and sync favorites; ask for notifications on the first favorite only.
  useEffect(() => {
    if (!ready.current || !snapshot) return;
    const pruned = pruneFavorites(favorites, snapshot.sessions.map((s) => s.id));
    void saveFavorites(AsyncStorage, slug, pruned);
    const t = setTimeout(async () => {
      if (pruned.size > 0 && snapshot.event.pushEnabled && !askedPush.current) {
        askedPush.current = true;
        pushToken.current = await getPushToken();
      }
      try {
        await fetch(`${API_BASE_URL}/api/public/events/${slug}/devices`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            deviceId: await deviceId(),
            platform: Platform.OS === "ios" ? "ios" : "android",
            pushToken: pushToken.current,
            favoriteSessionIds: [...pruned],
          }),
        });
      } catch {
        /* offline: synced on the next change */
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [favorites, snapshot, slug]);

  const value = useMemo<EventState>(
    () => ({
      status,
      snapshot,
      sessions: snapshot ? hydrateSessions(snapshot) : [],
      favorites,
      offline,
      needsAppUpdate,
      toggle: (id) => setFavorites((f) => toggleFavorite(f, id)),
      refresh,
    }),
    [status, snapshot, favorites, offline, needsAppUpdate, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
