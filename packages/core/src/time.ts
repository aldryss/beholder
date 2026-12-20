/**
 * Event times are entered in the event's local time zone and stored as UTC instants.
 * These helpers convert both ways with Intl only (no date library), DST-safe.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const partsCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsCache.set(tz, f);
  }
  return f;
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function toLocalParts(instant: Date, tz: string): LocalParts {
  const p: Record<string, number> = {};
  for (const part of formatter(tz).formatToParts(instant)) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  return { year: p.year!, month: p.month!, day: p.day!, hour: p.hour!, minute: p.minute!, second: p.second! };
}

/** Offset of `tz` from UTC at `instant`, in minutes (Paris summer = +120). */
export function tzOffsetMinutes(instant: Date, tz: string): number {
  const l = toLocalParts(instant, tz);
  const asUtc = Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute, l.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/**
 * Convert a local date + time in `tz` to a UTC instant.
 * Non-existent local times (spring-forward gap) resolve to the instant after the gap;
 * ambiguous times (fall-back) resolve to the first occurrence.
 */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const d = DATE_RE.exec(date);
  const t = TIME_RE.exec(time);
  if (!d || !t) throw new Error(`Invalid local date/time "${date} ${time}"`);
  const [y, mo, da] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [h, mi] = [Number(t[1]), Number(t[2])];
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) throw new Error(`Invalid local date/time "${date} ${time}"`);
  const naive = Date.UTC(y, mo - 1, da, h, mi);
  if (new Date(naive).getUTCDate() !== da) throw new Error(`Invalid date "${date}"`);
  // Try the offsets in effect just before and after the naive instant; keep the earliest that round-trips.
  const candidates = [-12, 12].map((hours) => tzOffsetMinutes(new Date(naive + hours * 3_600_000), tz));
  const results = [...new Set(candidates)]
    .map((off) => naive - off * 60_000)
    .filter((ms) => {
      const l = toLocalParts(new Date(ms), tz);
      return l.hour === h && l.minute === mi && l.day === da;
    })
    .sort((a, b) => a - b);
  if (results.length) return new Date(results[0]!);
  // Spring-forward gap: use the offset before the gap, which lands after it.
  return new Date(naive - candidates[0]! * 60_000);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day `YYYY-MM-DD` of an instant in `tz`. */
export function localDate(instant: Date, tz: string): string {
  const l = toLocalParts(instant, tz);
  return `${l.year}-${pad(l.month)}-${pad(l.day)}`;
}

/** Local wall-clock time `HH:mm` of an instant in `tz`. */
export function localTime(instant: Date, tz: string): string {
  const l = toLocalParts(instant, tz);
  return `${pad(l.hour)}:${pad(l.minute)}`;
}

/** Every calendar day between two `YYYY-MM-DD` dates, inclusive. */
export function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last && days.length < 60) {
    days.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
