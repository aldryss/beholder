import { FormatError, type FormatAdapter, type LocalizedEntry } from "./types";

/** RFC 4180 CSV parser. Accepts CRLF/LF line endings and quoted fields containing newlines. */
export function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let quoteStartLine = 1;

  for (let i = 0; i < content.length; i++) {
    const c = content[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (c === "\n") line++;
        field += c;
      }
      continue;
    }
    if (c === '"') {
      if (field !== "") throw new FormatError("Unexpected quote inside an unquoted field", line);
      inQuotes = true;
      quoteStartLine = line;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && content[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      line++;
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new FormatError("Unterminated quoted field", quoteStartLine);
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully empty lines.
  return rows.filter((r) => r.some((f) => f !== ""));
}

export function toCsv(rows: string[][]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

function buildEntries(
  rows: string[][],
  keyCol: number,
  descCol: number | undefined,
  localeCols: Array<[number, string]>,
): LocalizedEntry[] {
  const seen = new Set<string>();
  const entries: LocalizedEntry[] = [];
  rows.slice(1).forEach((r, i) => {
    const key = (r[keyCol] ?? "").trim();
    if (!key) throw new FormatError("Empty key", i + 2);
    if (seen.has(key)) throw new FormatError(`Duplicate key "${key}"`, i + 2);
    seen.add(key);
    const texts: Record<string, string> = {};
    for (const [col, locale] of localeCols) {
      const v = r[col];
      if (v !== undefined && v !== "") texts[locale] = v;
    }
    const entry: LocalizedEntry = { key, texts };
    const desc = descCol !== undefined ? r[descCol]?.trim() : undefined;
    if (desc) entry.description = desc;
    entries.push(entry);
  });
  return entries;
}

/**
 * Godot translation CSV: first column is `keys`, other columns are locale codes.
 * Columns whose header starts with `_` are ignored on import (Babelforge convention for notes).
 */
export const csvGodot: FormatAdapter = {
  id: "csv-godot",
  label: "CSV (Godot)",
  multiLocale: true,
  extensions: [".csv"],
  contentType: "text/csv; charset=utf-8",
  parse(content) {
    const rows = parseCsv(content);
    const header = rows[0];
    if (!header || !/^keys?$/i.test(header[0]?.trim() ?? "")) {
      throw new FormatError('Godot CSV must start with a "keys" column', 1);
    }
    const localeCols = header
      .map((h, i) => [i, h.trim()] as [number, string])
      .slice(1)
      .filter(([, h]) => h !== "" && !h.startsWith("_"));
    return buildEntries(rows, 0, undefined, localeCols);
  },
  serialize(entries, locales) {
    return toCsv([["keys", ...locales], ...entries.map((e) => [e.key, ...locales.map((l) => e.texts[l] ?? "")])]);
  },
};

const UNITY_LOCALE_HEADER = /^(.*)\(([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)\)\s*$/;

function displayName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Unity Localization package CSV: `Key`, optional `Id`, `Shared Comments`, then one column per
 * locale named `Language Name(code)`. Per-locale `... Comments` columns are ignored.
 */
export const csvUnity: FormatAdapter = {
  id: "csv-unity",
  label: "CSV (Unity Localization)",
  multiLocale: true,
  extensions: [".csv"],
  contentType: "text/csv; charset=utf-8",
  parse(content) {
    const rows = parseCsv(content);
    const header = (rows[0] ?? []).map((h) => h.trim());
    const keyCol = header.findIndex((h) => h.toLowerCase() === "key");
    if (keyCol < 0) throw new FormatError('Unity CSV must have a "Key" column', 1);
    const descIdx = header.findIndex((h) => h.toLowerCase() === "shared comments");
    const localeCols: Array<[number, string]> = [];
    header.forEach((h, i) => {
      if (/comments$/i.test(h)) return;
      const m = UNITY_LOCALE_HEADER.exec(h);
      if (m) localeCols.push([i, m[2]!.replace("_", "-")]);
    });
    if (localeCols.length === 0) throw new FormatError('No locale column found (expected e.g. "English(en)")', 1);
    return buildEntries(rows, keyCol, descIdx >= 0 ? descIdx : undefined, localeCols);
  },
  serialize(entries, locales) {
    const header = ["Key", "Shared Comments", ...locales.map((l) => `${displayName(l)}(${l})`)];
    return toCsv([header, ...entries.map((e) => [e.key, e.description ?? "", ...locales.map((l) => e.texts[l] ?? "")])]);
  },
};
