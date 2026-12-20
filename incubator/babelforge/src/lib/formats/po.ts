import { FormatError, type FormatAdapter, type LocalizedEntry } from "./types";

/** Separator used by gettext between msgctxt and msgid. Kept inside Babelforge keys. */
export const PO_CONTEXT_SEPARATOR = "\u0004";

function unescapePo(s: string, line: number): string {
  return s.replace(/\\(.)/g, (_, c: string) => {
    switch (c) {
      case "n":
        return "\n";
      case "t":
        return "\t";
      case "r":
        return "\r";
      case '"':
        return '"';
      case "\\":
        return "\\";
      default:
        throw new FormatError(`Unknown escape sequence \\${c}`, line);
    }
  });
}

function escapePo(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\t/g, "\\t").replace(/\r/g, "\\r").replace(/\n/g, "\\n");
}

function quoted(rest: string, line: number): string {
  const m = /^"(.*)"\s*$/.exec(rest.trim());
  if (!m) throw new FormatError("Expected a quoted string", line);
  return unescapePo(m[1]!, line);
}

interface PoBlock {
  ctxt?: string;
  id?: string;
  str?: string;
  comments: string[];
  obsolete: boolean;
}

export const po: FormatAdapter = {
  id: "po",
  label: "Gettext PO",
  multiLocale: false,
  extensions: [".po", ".pot"],
  contentType: "text/x-gettext-translation; charset=utf-8",
  parse(content, locale) {
    const lines = content.split(/\r?\n/);
    const entries: LocalizedEntry[] = [];
    let block: PoBlock = { comments: [], obsolete: false };
    let current: "ctxt" | "id" | "str" | "ignored" | null = null;

    const flush = () => {
      if (block.id !== undefined && block.id !== "" && !block.obsolete) {
        const key = block.ctxt !== undefined ? `${block.ctxt}${PO_CONTEXT_SEPARATOR}${block.id}` : block.id;
        const entry: LocalizedEntry = { key, texts: { [locale]: block.str ?? "" } };
        if (block.comments.length) entry.description = block.comments.join("\n");
        entries.push(entry);
      }
      block = { comments: [], obsolete: false };
      current = null;
    };

    lines.forEach((raw, i) => {
      const n = i + 1;
      const line = raw.trim();
      if (line === "") {
        flush();
        return;
      }
      // A comment after a complete msgstr starts a new entry even without a blank line.
      if (line.startsWith("#") && block.str !== undefined) flush();
      if (line.startsWith("#~")) {
        block.obsolete = true;
        return;
      }
      if (line.startsWith("#.")) {
        block.comments.push(line.slice(2).trim());
        return;
      }
      if (line.startsWith("#")) return;

      const kw = /^(msgctxt|msgid_plural|msgid|msgstr(?:\[(\d+)\])?)\s+(.*)$/.exec(line);
      if (kw) {
        const [, keyword, pluralIndex, rest] = kw;
        if ((keyword === "msgctxt" || keyword === "msgid") && block.str !== undefined) flush();
        const value = quoted(rest!, n);
        if (keyword === "msgctxt") {
          block.ctxt = value;
          current = "ctxt";
        } else if (keyword === "msgid") {
          block.id = value;
          current = "id";
        } else if (keyword === "msgid_plural") {
          current = "ignored"; // plural forms: V1
        } else if (pluralIndex === undefined || pluralIndex === "0") {
          block.str = value;
          current = "str";
        } else {
          current = "ignored";
        }
        return;
      }
      if (line.startsWith('"')) {
        const value = quoted(line, n);
        if (current === "ctxt") block.ctxt += value;
        else if (current === "id") block.id += value;
        else if (current === "str") block.str += value;
        else if (current === null) throw new FormatError("Continuation string without keyword", n);
        return;
      }
      throw new FormatError(`Unexpected content "${line.slice(0, 30)}"`, n);
    });
    flush();
    return entries;
  },
  serialize(entries, [locale]) {
    const multiline = (keyword: string, value: string) => {
      if (!value.includes("\n") || value.indexOf("\n") === value.length - 1) {
        return `${keyword} "${escapePo(value)}"`;
      }
      const parts = value.split(/(?<=\n)/);
      return [`${keyword} ""`, ...parts.map((p) => `"${escapePo(p)}"`)].join("\n");
    };
    const header = [
      'msgid ""',
      'msgstr ""',
      `"Language: ${locale}\\n"`,
      '"MIME-Version: 1.0\\n"',
      '"Content-Type: text/plain; charset=UTF-8\\n"',
      '"Content-Transfer-Encoding: 8bit\\n"',
      '"X-Generator: Babelforge\\n"',
    ].join("\n");
    const blocks = entries.map((e) => {
      const out: string[] = [];
      if (e.description) for (const c of e.description.split("\n")) out.push(`#. ${c}`);
      const sep = e.key.indexOf(PO_CONTEXT_SEPARATOR);
      if (sep >= 0) {
        out.push(multiline("msgctxt", e.key.slice(0, sep)));
        out.push(multiline("msgid", e.key.slice(sep + 1)));
      } else {
        out.push(multiline("msgid", e.key));
      }
      out.push(multiline("msgstr", e.texts[locale!] ?? ""));
      return out.join("\n");
    });
    return [header, ...blocks].join("\n\n") + "\n";
  },
};
