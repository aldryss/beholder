import { FormatError, type FormatAdapter, type LocalizedEntry } from "./types";

function parseJsonObject(content: string): Record<string, unknown> {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (e) {
    throw new FormatError(`Invalid JSON: ${(e as Error).message}`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new FormatError("JSON root must be an object");
  }
  return data as Record<string, unknown>;
}

export const jsonFlat: FormatAdapter = {
  id: "json-flat",
  label: "JSON (flat)",
  multiLocale: false,
  extensions: [".json"],
  contentType: "application/json; charset=utf-8",
  parse(content, locale) {
    const data = parseJsonObject(content);
    return Object.entries(data).map(([key, value]) => {
      if (typeof value !== "string") {
        throw new FormatError(`Value of "${key}" must be a string; use json-nested for nested objects`);
      }
      return { key, texts: { [locale]: value } };
    });
  },
  serialize(entries, [locale]) {
    const out: Record<string, string> = {};
    for (const e of entries) {
      const text = e.texts[locale!];
      if (text !== undefined) out[e.key] = text;
    }
    return JSON.stringify(out, null, 2) + "\n";
  },
};

function flatten(node: Record<string, unknown>, prefix: string, out: LocalizedEntry[], locale: string) {
  for (const [k, v] of Object.entries(node)) {
    if (k.includes(".")) {
      throw new FormatError(`Key segment "${k}" contains a dot; nested JSON keys cannot contain dots`);
    }
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.push({ key, texts: { [locale]: v } });
    else if (typeof v === "object" && v !== null && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out, locale);
    else throw new FormatError(`Value of "${key}" must be a string or an object`);
  }
}

export const jsonNested: FormatAdapter = {
  id: "json-nested",
  label: "JSON (nested, i18next style)",
  multiLocale: false,
  extensions: [".json"],
  contentType: "application/json; charset=utf-8",
  parse(content, locale) {
    const out: LocalizedEntry[] = [];
    flatten(parseJsonObject(content), "", out, locale);
    return out;
  },
  serialize(entries, [locale]) {
    const root: Record<string, unknown> = {};
    for (const e of entries) {
      const text = e.texts[locale!];
      if (text === undefined) continue;
      const parts = e.key.split(".");
      let node = root;
      for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i]!;
        const existing = node[part];
        if (typeof existing === "string") {
          throw new FormatError(`Key "${e.key}" conflicts with leaf "${parts.slice(0, i + 1).join(".")}"`);
        }
        node = (existing as Record<string, unknown>) ?? (node[part] = {});
      }
      const leaf = parts[parts.length - 1]!;
      if (typeof node[leaf] === "object") {
        throw new FormatError(`Key "${e.key}" is both a leaf and an object`);
      }
      node[leaf] = text;
    }
    return JSON.stringify(root, null, 2) + "\n";
  },
};
