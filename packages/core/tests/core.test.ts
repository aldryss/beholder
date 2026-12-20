import { describe, expect, it } from "vitest";
import {
  buildIcs,
  detectConflicts,
  diffSession,
  eachDay,
  foldLine,
  groupByDay,
  localDate,
  localTime,
  nowAndNext,
  parseDate,
  parseSessionsCsv,
  parseTime,
  pruneFavorites,
  publishBlockers,
  recommendedPlan,
  snapshotSchema,
  toggleFavorite,
  zonedToUtc,
  loadFavorites,
  saveFavorites,
  type TimedSession,
} from "../src";

describe("time zones", () => {
  it("converts local event time to UTC in summer and winter", () => {
    expect(zonedToUtc("2027-07-10", "14:00", "Europe/Paris").toISOString()).toBe("2027-07-10T12:00:00.000Z");
    expect(zonedToUtc("2027-01-10", "14:00", "Europe/Paris").toISOString()).toBe("2027-01-10T13:00:00.000Z");
    expect(zonedToUtc("2027-07-10", "14:00", "America/New_York").toISOString()).toBe("2027-07-10T18:00:00.000Z");
    expect(zonedToUtc("2027-07-10", "09:30", "Asia/Tokyo").toISOString()).toBe("2027-07-10T00:30:00.000Z");
  });
  it("handles the spring-forward gap and the fall-back overlap", () => {
    // 02:30 does not exist in Paris on 2027-03-28: resolved after the gap.
    expect(localTime(zonedToUtc("2027-03-28", "02:30", "Europe/Paris"), "Europe/Paris")).toBe("03:30");
    // 02:30 happens twice on 2027-10-31: first occurrence (summer time).
    expect(zonedToUtc("2027-10-31", "02:30", "Europe/Paris").toISOString()).toBe("2027-10-31T00:30:00.000Z");
  });
  it("round-trips and rejects invalid input", () => {
    const d = zonedToUtc("2027-03-14", "23:45", "Europe/Paris");
    expect([localDate(d, "Europe/Paris"), localTime(d, "Europe/Paris")]).toEqual(["2027-03-14", "23:45"]);
    expect(() => zonedToUtc("2027-02-30", "10:00", "Europe/Paris")).toThrow();
    expect(() => zonedToUtc("2027-02-10", "25:00", "Europe/Paris")).toThrow();
  });
  it("lists days", () => {
    expect(eachDay("2027-02-27", "2027-03-01")).toEqual(["2027-02-27", "2027-02-28", "2027-03-01"]);
  });
});

const at = (h: number, m = 0) => new Date(Date.UTC(2027, 2, 14, h, m));
const session = (id: string, start: number, end: number, roomId: string | null, speakerIds: string[] = [], status: "SCHEDULED" | "CANCELLED" = "SCHEDULED"): TimedSession => ({
  id,
  title: id,
  startsAt: at(start),
  endsAt: at(end),
  roomId,
  speakerIds,
  status,
});

describe("conflicts", () => {
  it("finds room overlaps and speakers in two places", () => {
    const conflicts = detectConflicts([
      session("a", 10, 11, "r1", ["s1"]),
      session("b", 10, 12, "r1"),
      session("c", 11, 12, "r2", ["s1"]),
      session("d", 10, 11, "r3", ["s1"]),
      session("e", 10, 11, "r1", [], "CANCELLED"),
    ]);
    expect(conflicts).toEqual([
      { kind: "room", roomId: "r1", sessionIds: ["a", "b"] },
      { kind: "speaker", speakerId: "s1", sessionIds: ["a", "d"] },
    ]);
  });
  it("treats back-to-back sessions as compatible", () => {
    expect(detectConflicts([session("a", 10, 11, "r1", ["s"]), session("b", 11, 12, "r1", ["s"])])).toEqual([]);
  });
  it("scales to a large programme", () => {
    const many = Array.from({ length: 3000 }, (_, i) => session(`s${i}`, 8 + (i % 12), 9 + (i % 12), `r${i}`));
    const t = performance.now();
    detectConflicts(many);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe("schedule views", () => {
  it("computes now and next", () => {
    const list = [session("live", 9, 11, null), session("soon", 11, 12, null), session("later", 14, 15, null), session("x", 9, 11, null, [], "CANCELLED")];
    const { now, next } = nowAndNext(list, at(10, 30));
    expect(now.map((s) => s.id)).toEqual(["live"]);
    expect(next.map((s) => s.id)).toEqual(["soon"]);
  });
  it("groups by local day, so a late-night UTC session lands on the right day", () => {
    const tokyo = [{ title: "Opening", startsAt: new Date("2027-03-13T23:30:00Z") }, { title: "Late", startsAt: new Date("2027-03-14T14:00:00Z") }];
    expect([...groupByDay(tokyo, "Asia/Tokyo").keys()]).toEqual(["2027-03-14"]);
    expect([...groupByDay(tokyo, "UTC").keys()]).toEqual(["2027-03-13", "2027-03-14"]);
  });
});

describe("diffSession", () => {
  const base = { title: "VA Q&A", startsAt: at(13), endsAt: at(14), roomName: "Room A", status: "SCHEDULED" as const };
  it("describes room and time changes in event time", () => {
    expect(diffSession(base, { ...base, roomName: "Room C" }, "Europe/Paris")).toEqual({
      kinds: ["moved_room"],
      message: "VA Q&A — moved to Room C, 14:00",
    });
    expect(diffSession(base, { ...base, startsAt: at(15), endsAt: at(16) }, "Europe/Paris")?.message).toBe("VA Q&A — now at 16:00");
    expect(diffSession(base, { ...base, startsAt: new Date(Date.UTC(2027, 2, 15, 9)), endsAt: new Date(Date.UTC(2027, 2, 15, 10)) }, "Europe/Paris")?.message).toBe(
      "VA Q&A — now at Mon 10:00",
    );
  });
  it("reports cancellations and ignores irrelevant edits", () => {
    expect(diffSession(base, { ...base, status: "CANCELLED", roomName: "B" }, "UTC")).toEqual({ kinds: ["cancelled"], message: "VA Q&A — cancelled" });
    expect(diffSession(base, { ...base, title: "VA Q&A!" }, "UTC")).toBeNull();
  });
});

describe("ics", () => {
  it("escapes text and folds long lines on character boundaries", () => {
    const ics = buildIcs("Con; 2027", [
      { uid: "s1@conflux", title: "Panel, with; specials\nline", startsAt: at(10), endsAt: at(11), location: "Room A", cancelled: true },
    ], at(0));
    expect(ics).toContain("SUMMARY:Panel\\, with\\; specials\\nline\r\n");
    expect(ics).toContain("DTSTART:20270314T100000Z");
    expect(ics).toContain("X-WR-CALNAME:Con\\; 2027");
    expect(ics).toContain("STATUS:CANCELLED");
    const long = foldLine("DESCRIPTION:" + "é".repeat(80));
    for (const l of long.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(long.replace(/\r\n /g, "")).toBe("DESCRIPTION:" + "é".repeat(80));
  });
});

describe("CSV import", () => {
  it("reads an Excel FR export with ; separator, separate date and French times", () => {
    const csv = "\ufeffTitre;Jour;Début;Fin;Salle;Thématique;Intervenants\n" + "Doublage VF;14/03/2027;14h;15h30;Salle A;Doublage;Alice; Bob\n";
    // Unquoted "Alice; Bob" splits into an extra column: speakers keep only "Alice".
    const r = parseSessionsCsv(csv, "Europe/Paris");
    expect(r.errors).toEqual([]);
    expect(r.sessions[0]).toMatchObject({
      title: "Doublage VF",
      startsAt: new Date("2027-03-14T13:00:00Z"),
      endsAt: new Date("2027-03-14T14:30:00Z"),
      room: "Salle A",
      track: "Doublage",
      speakers: ["Alice"],
    });
  });
  it("supports full date-times, durations, quoted speaker lists and overnight sessions", () => {
    const csv = [
      "title,start,end,duration,speakers,tags",
      'Opening,2027-03-14 10:00,,30,"Alice, Bob & Carol","main;live"',
      "Rave,2027-03-14 23:00,01:00,,,",
    ].join("\n");
    const r = parseSessionsCsv(csv, "UTC");
    expect(r.errors).toEqual([]);
    expect(r.sessions[0]).toMatchObject({ endsAt: new Date("2027-03-14T10:30:00Z"), speakers: ["Alice", "Bob", "Carol"], tags: ["main", "live"] });
    expect(r.sessions[1]!.endsAt.toISOString()).toBe("2027-03-15T01:00:00.000Z");
  });
  it("reports every invalid line with its number", () => {
    const csv = "title,date,start,end\n,2027-03-14,10:00,11:00\nB,2027-13-14,10:00,11:00\nC,2027-03-14,10:00,09:00x\nD,2027-03-14,10:00,10:00\n";
    const r = parseSessionsCsv(csv, "UTC");
    expect(r.errors.map((e) => e.line)).toEqual([2, 3, 4, 5]);
    expect(r.sessions).toEqual([]);
  });
  it("reports missing columns", () => {
    expect(parseSessionsCsv("name,room\nx,y\n", "UTC").errors[0]!.message).toMatch(/Missing column\(s\): start, end/);
  });
  it("parses date and time variants", () => {
    expect(parseDate("4.3.2027")).toBe("2027-03-04");
    expect(parseDate("2027-3-4")).toBe("2027-03-04");
    expect(parseTime("9h05")).toBe("09:05");
    expect(parseTime("24:00")).toBeNull();
  });
});

describe("plans", () => {
  it("blocks publishing beyond limits and recommends the cheapest fitting plan", () => {
    expect(publishBlockers("FREE", { sessions: 41, rooms: 3, exhibitors: 0 })).toEqual(["41 sessions, your plan allows 40"]);
    expect(recommendedPlan({ sessions: 120, rooms: 6, exhibitors: 50 })).toBe("COMMUNITY");
    expect(recommendedPlan({ sessions: 10, rooms: 1, exhibitors: 0 })).toBe("FREE");
    expect(recommendedPlan({ sessions: 1000, rooms: 1, exhibitors: 0 })).toBe("PRO");
  });
});

describe("favorites", () => {
  it("toggles, prunes and persists through any key-value store", async () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    let fav = toggleFavorite(new Set(), "a");
    fav = toggleFavorite(fav, "b");
    fav = toggleFavorite(fav, "a");
    await saveFavorites(store, "con", fav);
    expect([...(await loadFavorites(store, "con"))]).toEqual(["b"]);
    expect([...pruneFavorites(new Set(["b", "gone"]), ["b"])]).toEqual(["b"]);
    mem.set("conflux:favorites:bad", "{not json");
    expect((await loadFavorites(store, "bad")).size).toBe(0);
  });
});

describe("snapshot schema", () => {
  it("rejects an unknown schema version", () => {
    expect(snapshotSchema.safeParse({ schemaVersion: 2 }).success).toBe(false);
  });
});
