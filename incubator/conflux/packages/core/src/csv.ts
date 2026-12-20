import { zonedToUtc } from "./time";

/** RFC 4180 parser with a configurable delimiter (Excel in French locales exports with `;`). */
export function parseDelimited(content: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const c = content[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === "") inQuotes = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && content[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (inQuotes) throw new Error("Unterminated quoted field");
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** Pick the delimiter that splits the header line into the most columns. */
export function detectDelimiter(content: string): string {
  const header = content.split(/\r?\n/, 1)[0] ?? "";
  return [",", ";", "\t"].map((d) => [d, header.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
}

type Field = "title" | "date" | "start" | "end" | "duration" | "room" | "track" | "speakers" | "description" | "tags";

const ALIASES: Record<Field, string[]> = {
  title: ["title", "titre", "name", "nom", "session"],
  date: ["date", "jour", "day"],
  start: ["start", "début", "debut", "heure", "start time", "heure de début", "begin", "starts at"],
  end: ["end", "fin", "end time", "heure de fin", "ends at"],
  duration: ["duration", "durée", "duree", "minutes"],
  room: ["room", "salle", "location", "lieu", "stage", "scène", "scene"],
  track: ["track", "thème", "theme", "thématique", "thematique", "catégorie", "categorie", "category"],
  speakers: ["speakers", "speaker", "intervenants", "intervenant", "invités", "invites", "guests", "guest"],
  description: ["description", "résumé", "resume", "summary", "abstract"],
  tags: ["tags", "étiquettes", "etiquettes", "labels"],
};

const normalise = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function mapHeader(header: string[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {};
  header.forEach((h, i) => {
    const n = normalise(h);
    for (const [field, aliases] of Object.entries(ALIASES) as Array<[Field, string[]]>) {
      if (map[field] === undefined && aliases.includes(n)) map[field] = i;
    }
  });
  return map;
}

/** Parse `2027-03-14`, `14/03/2027`, `14.03.2027` (day first) to ISO. */
export function parseDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return null;
}

/** Parse `14:00`, `14h`, `14h30`, `9:05` to `HH:mm`. */
export function parseTime(s: string): string | null {
  const m = /^(\d{1,2})\s*[:hH]\s*(\d{2})?$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** A cell may hold a full date-time (`2027-03-14 14:00`, `14/03/2027 14h`) or only a time. */
function parseDateTime(cell: string, fallbackDate: string | null): { date: string; time: string } | null {
  const t = cell.trim().replace("T", " ");
  const space = t.lastIndexOf(" ");
  if (space > 0) {
    const date = parseDate(t.slice(0, space));
    const time = parseTime(t.slice(space + 1));
    return date && time ? { date, time } : null;
  }
  const time = parseTime(t);
  return time && fallbackDate ? { date: fallbackDate, time } : null;
}

export interface ImportedSession {
  line: number;
  title: string;
  startsAt: Date;
  endsAt: Date;
  room: string | null;
  track: string | null;
  speakers: string[];
  description: string | null;
  tags: string[];
}

export interface CsvImportResult {
  sessions: ImportedSession[];
  errors: Array<{ line: number; message: string }>;
}

const splitList = (s: string | undefined, seps: RegExp) =>
  (s ?? "")
    .split(seps)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Parse a programme spreadsheet. All rows are validated; the caller should refuse the import
 * when `errors` is not empty (atomic import).
 */
export function parseSessionsCsv(content: string, tz: string): CsvImportResult {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  let rows: string[][];
  try {
    rows = parseDelimited(text, detectDelimiter(text));
  } catch (e) {
    return { sessions: [], errors: [{ line: 0, message: (e as Error).message }] };
  }
  const header = rows[0];
  if (!header) return { sessions: [], errors: [{ line: 1, message: "The file is empty" }] };
  const col = mapHeader(header);
  const missing = (["title", "start"] as const).filter((f) => col[f] === undefined);
  if (col.end === undefined && col.duration === undefined) missing.push("end" as never);
  if (missing.length) {
    return { sessions: [], errors: [{ line: 1, message: `Missing column(s): ${missing.join(", ")}` }] };
  }

  const result: CsvImportResult = { sessions: [], errors: [] };
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (f: Field) => (col[f] === undefined ? undefined : (r[col[f]!] ?? "").trim());
    const err = (message: string) => result.errors.push({ line, message });

    const title = get("title");
    if (!title) return err("Title is empty");
    const date = get("date") ? parseDate(get("date")!) : null;
    if (get("date") && !date) return err(`Unrecognised date "${get("date")}"`);
    const start = parseDateTime(get("start") ?? "", date);
    if (!start) return err(`Unrecognised start "${get("start")}"${date ? "" : " (add a date column or a full date)"}`);

    let startsAt: Date;
    let endsAt: Date;
    try {
      startsAt = zonedToUtc(start.date, start.time, tz);
      if (get("end")) {
        const end = parseDateTime(get("end")!, start.date);
        if (!end) return err(`Unrecognised end "${get("end")}"`);
        endsAt = zonedToUtc(end.date, end.time, tz);
        // "23:00 → 01:00" without dates means the session ends the next day.
        // Equal times stay an error: far more likely a typo than a 24-hour session.
        if (endsAt < startsAt && !/\d{4}|\//.test(get("end")!)) endsAt = new Date(endsAt.getTime() + 86_400_000);
      } else {
        const minutes = Number(get("duration"));
        if (!Number.isFinite(minutes) || minutes <= 0) return err(`Invalid duration "${get("duration")}"`);
        endsAt = new Date(startsAt.getTime() + minutes * 60_000);
      }
    } catch (e) {
      return err((e as Error).message);
    }
    if (endsAt <= startsAt) return err("End must be after start");
    if (endsAt.getTime() - startsAt.getTime() > 86_400_000) return err("A session cannot last more than 24 hours");

    result.sessions.push({
      line,
      title: title.slice(0, 200),
      startsAt,
      endsAt,
      room: get("room") || null,
      track: get("track") || null,
      speakers: splitList(get("speakers"), /[;,]|\s+&\s+/),
      description: get("description") || null,
      tags: splitList(get("tags"), /[;,]/),
    });
  });
  return result;
}
