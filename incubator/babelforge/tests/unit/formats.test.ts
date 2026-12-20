import { describe, expect, it } from "vitest";
import { detectFormat, FormatError, getFormat, PO_CONTEXT_SEPARATOR, stripBom } from "@/lib/formats";
import { parseCsv, toCsv } from "@/lib/formats/csv";

describe("json-flat", () => {
  const f = getFormat("json-flat");
  it("round-trips", () => {
    const src = '{\n  "menu.start": "Start",\n  "menu.quit": "Quit \\"now\\""\n}\n';
    const entries = f.parse(src, "en");
    expect(entries).toEqual([
      { key: "menu.start", texts: { en: "Start" } },
      { key: "menu.quit", texts: { en: 'Quit "now"' } },
    ]);
    expect(f.serialize(entries, ["en"])).toBe(src);
  });
  it("rejects nested values", () => {
    expect(() => f.parse('{"a":{"b":"c"}}', "en")).toThrow(FormatError);
  });
  it("rejects invalid JSON with a clear message", () => {
    expect(() => f.parse("{", "en")).toThrow(/Invalid JSON/);
  });
});

describe("json-nested", () => {
  const f = getFormat("json-nested");
  it("flattens and rebuilds", () => {
    const entries = f.parse('{"menu":{"start":"Start","sub":{"x":"X"}},"title":"T"}', "en");
    expect(entries.map((e) => e.key)).toEqual(["menu.start", "menu.sub.x", "title"]);
    expect(JSON.parse(f.serialize(entries, ["en"]))).toEqual({ menu: { start: "Start", sub: { x: "X" } }, title: "T" });
  });
  it("detects leaf/object conflicts on export", () => {
    const entries = [
      { key: "a", texts: { en: "1" } },
      { key: "a.b", texts: { en: "2" } },
    ];
    expect(() => f.serialize(entries, ["en"])).toThrow(FormatError);
  });
  it("skips entries without text for the locale", () => {
    expect(f.serialize([{ key: "a", texts: { en: "x" } }], ["fr"])).toBe("{}\n");
  });
});

describe("po", () => {
  const f = getFormat("po");
  const sample = [
    'msgid ""',
    'msgstr ""',
    '"Language: fr\\n"',
    "",
    "#. Main menu button",
    "#: scenes/menu.tscn",
    'msgid "Start"',
    'msgstr "Commencer"',
    "",
    'msgctxt "armor"',
    'msgid "Back"',
    'msgstr "Dos"',
    "",
    'msgid ""',
    '"Line one\\n"',
    '"Line two"',
    'msgstr "Ligne un\\nLigne deux"',
    "",
    '#~ msgid "Old"',
    '#~ msgstr "Vieux"',
  ].join("\n");

  it("parses comments, context, multiline and skips header/obsolete", () => {
    const entries = f.parse(sample, "fr");
    expect(entries).toEqual([
      { key: "Start", description: "Main menu button", texts: { fr: "Commencer" } },
      { key: `armor${PO_CONTEXT_SEPARATOR}Back`, texts: { fr: "Dos" } },
      { key: "Line one\nLine two", texts: { fr: "Ligne un\nLigne deux" } },
    ]);
  });

  it("round-trips through serialize", () => {
    const entries = f.parse(sample, "fr");
    const again = f.parse(f.serialize(entries, ["fr"]), "fr");
    expect(again).toEqual(entries);
  });

  it("handles entries not separated by blank lines", () => {
    const entries = f.parse('msgid "a"\nmsgstr "1"\n#. note\nmsgid "b"\nmsgstr "2"\n', "fr");
    expect(entries).toEqual([
      { key: "a", texts: { fr: "1" } },
      { key: "b", description: "note", texts: { fr: "2" } },
    ]);
  });

  it("reports the line of a syntax error", () => {
    expect(() => f.parse('msgid "a"\nmsgstr oops', "fr")).toThrow(/line 2/);
  });
});

describe("csv", () => {
  it("parses quoted fields with commas, quotes and newlines", () => {
    expect(parseCsv('a,"b,c","d ""q""\nnext"\r\n1,2,3\n\n')).toEqual([
      ["a", "b,c", 'd "q"\nnext'],
      ["1", "2", "3"],
    ]);
  });
  it("round-trips", () => {
    const rows = [
      ["keys", "en"],
      ["k", ' leading, "quoted"\nline'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  it("rejects unterminated quotes", () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/Unterminated/);
  });
});

describe("csv-godot", () => {
  const f = getFormat("csv-godot");
  it("parses locale columns and ignores underscore columns", () => {
    const entries = f.parse("keys,en,fr,_notes\nHELLO,Hello,Bonjour,greeting\nBYE,Bye,,\n", "en");
    expect(entries).toEqual([
      { key: "HELLO", texts: { en: "Hello", fr: "Bonjour" } },
      { key: "BYE", texts: { en: "Bye" } },
    ]);
  });
  it("rejects duplicate keys", () => {
    expect(() => f.parse("keys,en\nA,1\nA,2\n", "en")).toThrow(/Duplicate key "A"/);
  });
  it("serializes", () => {
    expect(f.serialize([{ key: "A", texts: { en: "x", fr: "y" } }], ["en", "fr"])).toBe("keys,en,fr\r\nA,x,y\r\n");
  });
});

describe("csv-unity", () => {
  const f = getFormat("csv-unity");
  it("parses Unity Localization exports", () => {
    const csv = 'Key,Id,Shared Comments,English(en),English(en) Comments,Chinese (Simplified)(zh-Hans)\nSTART,123,Menu,Start,ignored,开始\n';
    expect(f.parse(csv, "en")).toEqual([{ key: "START", description: "Menu", texts: { en: "Start", "zh-Hans": "开始" } }]);
  });
  it("serializes with language names", () => {
    const out = f.serialize([{ key: "A", description: "d", texts: { en: "x", de: "y" } }], ["en", "de"]);
    expect(out.split("\r\n")[0]).toBe("Key,Shared Comments,English(en),German(de)");
  });
});

describe("detectFormat", () => {
  it.each([
    ["fr.po", 'msgid "a"', "po"],
    ["en.json", '{"a":"b"}', "json-flat"],
    ["en.json", '{"a":{"b":"c"}}', "json-nested"],
    ["t.csv", "keys,en,fr\n", "csv-godot"],
    ["t.csv", "Key,English(en)\n", "csv-unity"],
    ["t.txt", "hello", null],
  ])("%s → %s", (name, content, expected) => {
    expect(detectFormat(name, content)).toBe(expected);
  });
  it("strips BOM", () => {
    expect(stripBom("\ufeff{}")).toBe("{}");
  });
});
