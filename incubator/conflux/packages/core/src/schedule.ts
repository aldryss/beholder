import { localDate } from "./time";

export interface TimedSession {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  roomId: string | null;
  speakerIds: string[];
  status: "SCHEDULED" | "CANCELLED";
}

export type Conflict =
  | { kind: "room"; roomId: string; sessionIds: [string, string] }
  | { kind: "speaker"; speakerId: string; sessionIds: [string, string] };

const overlaps = (a: TimedSession, b: TimedSession) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/**
 * Room double-bookings and speakers in two places at once. Cancelled sessions are ignored.
 * Sweep over sessions sorted by start: O(n log n + conflicts) instead of O(n²) on large programmes.
 */
export function detectConflicts(sessions: TimedSession[]): Conflict[] {
  const active = sessions.filter((s) => s.status !== "CANCELLED").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const conflicts: Conflict[] = [];
  const open: TimedSession[] = [];
  for (const s of active) {
    for (let i = open.length - 1; i >= 0; i--) if (open[i]!.endsAt <= s.startsAt) open.splice(i, 1);
    for (const o of open) {
      if (!overlaps(o, s)) continue;
      if (o.roomId && o.roomId === s.roomId) conflicts.push({ kind: "room", roomId: s.roomId, sessionIds: [o.id, s.id] });
      for (const sp of s.speakerIds) {
        if (o.speakerIds.includes(sp)) conflicts.push({ kind: "speaker", speakerId: sp, sessionIds: [o.id, s.id] });
      }
    }
    open.push(s);
  }
  return conflicts;
}

/** Sessions running now, and those starting within `horizonMinutes`. */
export function nowAndNext<T extends Pick<TimedSession, "startsAt" | "endsAt" | "status">>(
  sessions: T[],
  now: Date,
  horizonMinutes = 90,
): { now: T[]; next: T[] } {
  const horizon = new Date(now.getTime() + horizonMinutes * 60_000);
  const live = sessions.filter((s) => s.status !== "CANCELLED");
  const byStart = (a: T, b: T) => a.startsAt.getTime() - b.startsAt.getTime();
  return {
    now: live.filter((s) => s.startsAt <= now && s.endsAt > now).sort(byStart),
    next: live.filter((s) => s.startsAt > now && s.startsAt <= horizon).sort(byStart),
  };
}

/** Group sessions by local day in the event time zone, each day sorted by start then title. */
export function groupByDay<T extends Pick<TimedSession, "startsAt" | "title">>(sessions: T[], tz: string): Map<string, T[]> {
  const days = new Map<string, T[]>();
  const sorted = [...sessions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.title.localeCompare(b.title));
  for (const s of sorted) {
    const day = localDate(s.startsAt, tz);
    const list = days.get(day);
    if (list) list.push(s);
    else days.set(day, [s]);
  }
  return days;
}
