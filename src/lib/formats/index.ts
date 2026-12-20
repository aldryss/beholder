import { csvGodot, csvUnity, parseCsv } from "./csv";
import { jsonFlat, jsonNested } from "./json";
import { po } from "./po";
import { FormatError, type FormatAdapter, type FormatId } from "./types";

export * from "./types";
export { PO_CONTEXT_SEPARATOR } from "./po";

export const FORMATS: Record<FormatId, FormatAdapter> = {
  "json-flat": jsonFlat,
  "json-nested": jsonNested,
  po,
  "csv-godot": csvGodot,
  "csv-unity": csvUnity,
};

export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];

export function getFormat(id: string): FormatAdapter {
  const f = FORMATS[id as FormatId];
  if (!f) throw new FormatError(`Unknown format "${id}". Supported: ${FORMAT_IDS.join(", ")}`);
  return f;
}

export function stripBom(content: string): string {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
}

/** Guess the format from the file name and content. Returns null when ambiguous. */
export function detectFormat(fileName: string, content: string): FormatId | null {
  const name = fileName.toLowerCase();
  const text = stripBom(content).trimStart();
  if (name.endsWith(".po") || name.endsWith(".pot")) return "po";
  if (name.endsWith(".json") || text.startsWith("{")) {
    try {
      const data = JSON.parse(text) as Record<string, unknown>;
      return Object.values(data).some((v) => typeof v === "object" && v !== null) ? "json-nested" : "json-flat";
    } catch {
      // A .json file that fails to parse is still JSON: let the parser report the precise error.
      return name.endsWith(".json") ? "json-flat" : null;
    }
  }
  if (name.endsWith(".csv")) {
    try {
      const header = parseCsv(text.split(/\r?\n/, 1)[0] ?? "")[0] ?? [];
      if (/^keys?$/i.test(header[0]?.trim() ?? "") && !header.some((h) => /\(.+\)/.test(h))) return "csv-godot";
      if (header.some((h) => h.trim().toLowerCase() === "key")) return "csv-unity";
    } catch {
      return null;
    }
  }
  if (/^\s*(#|msgid\s)/m.test(text)) return "po";
  return null;
}
