"use client";

import {
  groupByDay,
  hydrateSessions,
  loadFavorites,
  localTime,
  nowAndNext,
  pruneFavorites,
  saveFavorites,
  snapshotSchema,
  toggleFavorite,
  type Snapshot,
} from "@conflux/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Tab = "schedule" | "now" | "mine" | "exhibitors" | "info";
const REFRESH_MS = 5 * 60_000;

const browserStore = {
  getItem: (k: string) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      /* storage full or disabled: favorites stay in memory */
    }
  },
};

const snapshotKey = (slug: string) => `conflux:snapshot:${slug}`;

function deviceId(): string {
  const k = "conflux:device";
  let id = browserStore.getItem(k);
  if (!id) {
    id = crypto.randomUUID();
    browserStore.setItem(k, id);
  }
  return id;
}

export function AttendeeApp({ initial, preview }: { initial: Snapshot; preview: boolean }) {
  const slug = initial.event.slug;
  const [snap, setSnap] = useState(initial);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<Tab>("schedule");
  const [track, setTrack] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const loaded = useRef(false);

  const tz = snap.event.timezone;
  const sessions = useMemo(() => hydrateSessions(snap), [snap]);
  const rooms = useMemo(() => new Map(snap.rooms.map((r) => [r.id, r.name])), [snap]);
  const tracks = useMemo(() => new Map(snap.tracks.map((t) => [t.id, t])), [snap]);
  const speakers = useMemo(() => new Map(snap.speakers.map((s) => [s.id, s])), [snap]);

  // Restore favorites and a newer cached snapshot (offline reopen), register the service worker.
  useEffect(() => {
    void loadFavorites(browserStore, slug).then((f) => {
      setFavorites(f);
      loaded.current = true;
    });
    const cached = browserStore.getItem(snapshotKey(slug));
    if (cached) {
      const parsed = snapshotSchema.safeParse(JSON.parse(cached));
      if (parsed.success && parsed.data.contentVersion > initial.contentVersion) setSnap(parsed.data);
    }
    if (!preview && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(tick);
  }, [slug, initial.contentVersion, preview]);

  // Poll for changes with ETag: an unchanged event costs a 304.
  const refresh = useCallback(async () => {
    if (preview) return;
    try {
      const res = await fetch(`/api/public/events/${slug}`, { headers: { "if-none-match": `"v${snap.contentVersion}"` }, cache: "no-store" });
      setOffline(false);
      if (res.status !== 200) return;
      const parsed = snapshotSchema.safeParse(await res.json());
      if (!parsed.success) return; // Unknown schema version: keep the cached programme.
      setSnap(parsed.data);
      browserStore.setItem(snapshotKey(slug), JSON.stringify(parsed.data));
    } catch {
      setOffline(true);
    }
  }, [slug, snap.contentVersion, preview]);

  useEffect(() => {
    browserStore.setItem(snapshotKey(slug), JSON.stringify(snap));
  }, [slug, snap]);

  useEffect(() => {
    const id = setInterval(refresh, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Persist favorites locally and sync them anonymously (debounced) for organizer analytics.
  useEffect(() => {
    if (!loaded.current) return;
    const pruned = pruneFavorites(favorites, snap.sessions.map((s) => s.id));
    void saveFavorites(browserStore, slug, pruned);
    if (preview) return;
    const t = setTimeout(() => {
      void fetch(`/api/public/events/${slug}/devices`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId: deviceId(), platform: "web", favoriteSessionIds: [...pruned] }),
      }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [favorites, slug, snap.sessions, preview]);

  const q = query.trim().toLowerCase();
  const filtered = sessions.filter(
    (s) =>
      (!track || s.trackId === track) &&
      (!q ||
        s.title.toLowerCase().includes(q) ||
        (s.description ?? "").toLowerCase().includes(q) ||
        s.speakerIds.some((id) => speakers.get(id)?.name.toLowerCase().includes(q))),
  );
  const mine = sessions.filter((s) => favorites.has(s.id));
  const live = nowAndNext(sessions, now);
  const accent = snap.event.accentColor ?? undefined;
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T00:00:00Z`));

  const SessionList = ({ list, empty }: { list: typeof sessions; empty: string }) =>
    list.length === 0 ? (
      <p className="muted">{empty}</p>
    ) : (
      <>
        {[...groupByDay(list, tz).entries()].map(([day, items]) => (
          <section key={day} className="day">
            <h2>{dayLabel(day)}</h2>
            <div className="card" style={{ padding: 0 }}>
              {items.map((s) => {
                const t = s.trackId ? tracks.get(s.trackId) : undefined;
                const fav = favorites.has(s.id);
                return (
                  <div key={s.id} className={`session-row ${s.status === "CANCELLED" ? "cancelled" : ""}`} style={{ gridTemplateColumns: "90px 1fr auto" }}>
                    <div className="small">
                      {localTime(s.startsAt, tz)}
                      <div className="muted">{localTime(s.endsAt, tz)}</div>
                    </div>
                    <div>
                      <button
                        type="button"
                        className="title"
                        onClick={() => setOpen(open === s.id ? null : s.id)}
                        aria-expanded={open === s.id}
                        style={{ all: "unset", cursor: "pointer", fontWeight: 600 }}
                      >
                        {t && <span className="dot" style={{ background: t.color }} />}
                        {s.title}
                      </button>
                      <div className="small muted">
                        {[s.roomId ? rooms.get(s.roomId) : null, s.speakerIds.map((id) => speakers.get(id)?.name).filter(Boolean).join(", ")]
                          .filter(Boolean)
                          .join(" · ")}
                        {s.isFull && <span className="badge review"> full</span>}
                        {s.status === "CANCELLED" && <span className="badge stale"> cancelled</span>}
                      </div>
                      {open === s.id && (
                        <div className="small" style={{ marginTop: 6 }}>
                          {s.description && <p style={{ whiteSpace: "pre-wrap" }}>{s.description}</p>}
                          {s.tags.length > 0 && <p className="muted">#{s.tags.join(" #")}</p>}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setFavorites((f) => toggleFavorite(f, s.id))}
                      aria-pressed={fav}
                      aria-label={fav ? `Remove ${s.title} from my schedule` : `Add ${s.title} to my schedule`}
                      className={fav ? undefined : "secondary"}
                      style={{ padding: "4px 10px" }}
                    >
                      {fav ? "★" : "☆"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </>
    );

  return (
    <div style={accent ? ({ "--accent": accent } as React.CSSProperties) : undefined}>
      <header className="top">
        <div className="row">
          {snap.event.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={snap.event.logoUrl} alt="" height={32} />
          )}
          <strong>{snap.event.name}</strong>
        </div>
        {offline && <span className="badge stale">offline — showing saved programme</span>}
      </header>
      <main>
        {preview && <div className="alert error">Preview of a draft: attendees cannot see this page yet.</div>}
        {snap.event.tagline && <p className="muted">{snap.event.tagline}</p>}
        <nav className="tabs" aria-label="Sections">
          {(
            [
              ["schedule", "Schedule"],
              ["now", "Now"],
              ["mine", `My schedule (${mine.length})`],
              ["exhibitors", "Exhibitors"],
              ["info", "Info"],
            ] as Array<[Tab, string]>
          ).map(([k, label]) => (
            <a
              key={k}
              href={`#${k}`}
              aria-current={tab === k ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setTab(k);
              }}
            >
              {label}
            </a>
          ))}
        </nav>

        {tab === "schedule" && (
          <>
            <div className="row">
              <input placeholder="Search a panel or a guest" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 2 }} />
              <select value={track} onChange={(e) => setTrack(e.target.value)} style={{ flex: 1 }} aria-label="Track">
                <option value="">All tracks</option>
                {snap.tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <SessionList list={filtered} empty="No session matches." />
          </>
        )}

        {tab === "now" && (
          <>
            <h2>Happening now</h2>
            <SessionList list={live.now} empty="Nothing right now." />
            <h2>Up next</h2>
            <SessionList list={live.next} empty="Nothing in the next 90 minutes." />
          </>
        )}

        {tab === "mine" && (
          <>
            {mine.length > 0 && (
              <p>
                <a className="button secondary" href={`/api/public/events/${slug}/calendar?ids=${[...favorites].join(",")}`}>
                  Add to my calendar (.ics)
                </a>
              </p>
            )}
            <SessionList list={mine} empty="Tap ☆ on a session to build your schedule." />
          </>
        )}

        {tab === "exhibitors" && (
          <div className="card" style={{ padding: 0 }}>
            {snap.exhibitors.length === 0 && <p style={{ padding: 16 }} className="muted">No exhibitor list yet.</p>}
            {snap.exhibitors.map((e) => (
              <div key={e.id} className="session-row" style={{ gridTemplateColumns: "80px 1fr" }}>
                <div className="small">{e.booth ?? ""}</div>
                <div>
                  <strong>{e.name}</strong>
                  {e.category && <span className="muted small"> · {e.category}</span>}
                  {e.description && <div className="small">{e.description}</div>}
                  {e.url && (
                    <div className="small">
                      <a href={e.url} rel="noopener noreferrer" target="_blank">
                        {e.url.replace(/^https?:\/\//, "")}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "info" && (
          <>
            {snap.announcements.length > 0 && <h2>Announcements</h2>}
            {snap.announcements.map((a) => (
              <div key={a.id} className="card" style={{ marginBottom: 8 }}>
                <strong>{a.title}</strong>
                <p style={{ whiteSpace: "pre-wrap", margin: "4px 0 0" }}>{a.body}</p>
              </div>
            ))}
            {snap.changes.length > 0 && (
              <>
                <h2>Schedule changes</h2>
                <ul>
                  {snap.changes.map((c) => (
                    <li key={c.id}>{c.message}</li>
                  ))}
                </ul>
              </>
            )}
            <h2>Venue</h2>
            <p>
              {snap.event.venueName}
              {snap.event.venueAddress && <span className="muted"> — {snap.event.venueAddress}</span>}
            </p>
            {snap.event.mapImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={snap.event.mapImageUrl} alt={`Map of ${snap.event.venueName ?? "the venue"}`} style={{ maxWidth: "100%", borderRadius: 8 }} />
            )}
            {snap.event.description && <p style={{ whiteSpace: "pre-wrap" }}>{snap.event.description}</p>}
          </>
        )}

        {snap.event.showBadge && (
          <p className="small muted" style={{ marginTop: 32, textAlign: "center" }}>
            Event app by <a href="/">Conflux</a>
          </p>
        )}
      </main>
    </div>
  );
}
