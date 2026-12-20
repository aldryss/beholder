export type QaSeverity = "error" | "warning";

export type QaCode =
  | "empty"
  | "placeholder_missing"
  | "placeholder_extra"
  | "tag_mismatch"
  | "max_length"
  | "newline_count"
  | "whitespace_edges"
  | "identical_to_source"
  | "end_punctuation";

export interface QaIssue {
  code: QaCode;
  severity: QaSeverity;
  message: string;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Length as perceived by players: one emoji or one accented letter counts as one. */
export function graphemeLength(s: string): number {
  let n = 0;
  for (const _ of segmenter.segment(s)) n++;
  return n;
}

const DOUBLE_BRACE = /\{\{\s*[\w.-]+\s*\}\}/g;
const SINGLE_BRACE = /\{[\w.-]+(?::[^{}]*)?\}/g;
const PRINTF = /%(?:\d+\$)?[-+ 0#]*(?:\d+|\*)?(?:\.\d+)?(?:hh|h|ll|l|L|z|j|t)?[sdifuxXoeEgGcp@]/g;

/** Extract placeholders. `%%` is a literal percent sign and is ignored. */
export function extractPlaceholders(s: string): string[] {
  const found: string[] = [];
  let rest = s.replace(/%%/g, "");
  rest = rest.replace(DOUBLE_BRACE, (m) => {
    found.push(m.replace(/\s+/g, ""));
    return "";
  });
  rest = rest.replace(SINGLE_BRACE, (m) => {
    found.push(m);
    return "";
  });
  for (const m of rest.matchAll(PRINTF)) found.push(m[0]);
  return found.sort();
}

const HTML_TAG = /<\/?([a-zA-Z][\w-]*)(?:[=\s][^<>]*)?\/?>/g;
const BBCODE_TAG = /\[\/?([a-z]+)(?:=[^\]]*)?\]/g;

/** Rich text tags normalised to their name and direction, e.g. `<color=#f00>` → `<color>`. */
export function extractTags(s: string): string[] {
  const tags: string[] = [];
  for (const m of s.matchAll(HTML_TAG)) {
    const closing = m[0].startsWith("</");
    const selfClosing = m[0].endsWith("/>");
    tags.push(`<${closing ? "/" : ""}${m[1]!.toLowerCase()}${selfClosing ? "/" : ""}>`);
  }
  for (const m of s.matchAll(BBCODE_TAG)) {
    tags.push(`[${m[0].startsWith("[/") ? "/" : ""}${m[1]}]`);
  }
  return tags.sort();
}

function multisetDiff(a: string[], b: string[]): string[] {
  const counts = new Map<string, number>();
  for (const x of b) counts.set(x, (counts.get(x) ?? 0) + 1);
  const missing: string[] = [];
  for (const x of a) {
    const c = counts.get(x) ?? 0;
    if (c > 0) counts.set(x, c - 1);
    else missing.push(x);
  }
  return missing;
}

const END_PUNCT = /[.!?:…。！？：]$/u;

export interface QaInput {
  source: string;
  translation: string;
  maxLength?: number | null;
}

export function runQa({ source, translation, maxLength }: QaInput): QaIssue[] {
  const issues: QaIssue[] = [];
  if (translation.trim() === "") {
    return [{ code: "empty", severity: "error", message: "Translation is empty" }];
  }

  const srcPh = extractPlaceholders(source);
  const trPh = extractPlaceholders(translation);
  const missing = multisetDiff(srcPh, trPh);
  const extra = multisetDiff(trPh, srcPh);
  if (missing.length) {
    issues.push({ code: "placeholder_missing", severity: "error", message: `Missing placeholder(s): ${missing.join(" ")}` });
  }
  if (extra.length) {
    issues.push({ code: "placeholder_extra", severity: "error", message: `Unknown placeholder(s): ${extra.join(" ")}` });
  }

  const srcTags = extractTags(source);
  const trTags = extractTags(translation);
  if (srcTags.join() !== trTags.join()) {
    const m = multisetDiff(srcTags, trTags);
    const e = multisetDiff(trTags, srcTags);
    const parts = [m.length ? `missing ${m.join(" ")}` : "", e.length ? `unexpected ${e.join(" ")}` : ""].filter(Boolean);
    issues.push({ code: "tag_mismatch", severity: "error", message: `Rich text tags differ: ${parts.join(", ")}` });
  }

  if (maxLength != null) {
    const len = graphemeLength(translation);
    if (len > maxLength) {
      issues.push({ code: "max_length", severity: "error", message: `${len} characters, limit is ${maxLength}` });
    }
  }

  const nl = (s: string) => (s.match(/\n/g) ?? []).length;
  if (nl(source) !== nl(translation)) {
    issues.push({
      code: "newline_count",
      severity: "warning",
      message: `Source has ${nl(source)} line break(s), translation has ${nl(translation)}`,
    });
  }

  const edges = (s: string) => [/^\s/.test(s), /\s$/.test(s)].join();
  if (edges(source) !== edges(translation)) {
    issues.push({ code: "whitespace_edges", severity: "warning", message: "Leading or trailing whitespace differs from source" });
  }

  if (translation === source && graphemeLength(source) > 3) {
    issues.push({ code: "identical_to_source", severity: "warning", message: "Translation is identical to the source" });
  }

  const srcEnd = END_PUNCT.exec(source.trimEnd())?.[0];
  const trEnd = END_PUNCT.exec(translation.trimEnd())?.[0];
  if (Boolean(srcEnd) !== Boolean(trEnd)) {
    issues.push({ code: "end_punctuation", severity: "warning", message: "Ending punctuation differs from source" });
  }

  return issues;
}

export const hasBlockingIssue = (issues: QaIssue[]) => issues.some((i) => i.severity === "error");
