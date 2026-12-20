import { describe, expect, it } from "vitest";
import { extractPlaceholders, extractTags, graphemeLength, hasBlockingIssue, runQa } from "@/lib/qa";

const codes = (source: string, translation: string, maxLength?: number) =>
  runQa({ source, translation, maxLength }).map((i) => i.code);

describe("extractPlaceholders", () => {
  it("finds every supported syntax and ignores %%", () => {
    expect(extractPlaceholders("{name} has {0} and {1:N2} {{ count }} %s %1$d %.2f 100%%")).toEqual(
      ["%.2f", "%1$d", "%s", "{0}", "{1:N2}", "{name}", "{{count}}"].sort(),
    );
  });
});

describe("extractTags", () => {
  it("normalises HTML-like and BBCode tags", () => {
    expect(extractTags('<color=#ff0000>Hot</color> <br/> [b]x[/b] [Press E]')).toEqual(
      ["<color>", "</color>", "<br/>", "[b]", "[/b]"].sort(),
    );
  });
});

describe("graphemeLength", () => {
  it("counts emoji and combining marks as one", () => {
    expect(graphemeLength("👍🏽é")).toBe(2);
    expect(graphemeLength("e\u0301")).toBe(1);
  });
});

describe("runQa", () => {
  it("accepts a correct translation", () => {
    expect(codes("Hello {name}!", "Bonjour {name} !")).toEqual([]);
  });
  it("flags empty translations only", () => {
    expect(codes("Hello", "  ")).toEqual(["empty"]);
  });
  it("flags missing and extra placeholders", () => {
    expect(codes("{a} and {b}", "{a} et {c}")).toEqual(["placeholder_missing", "placeholder_extra"]);
  });
  it("allows reordering placeholders", () => {
    expect(codes("%1$s gives %2$s", "%2$s reçoit de %1$s")).toEqual([]);
  });
  it("flags tag mismatch", () => {
    expect(codes("<b>Go</b>", "<b>Vas-y")).toContain("tag_mismatch");
  });
  it("tolerates a changed tag attribute", () => {
    expect(codes("<color=red>Hot</color>", "<color=#f00>Chaud</color>")).toEqual([]);
  });
  it("enforces max length in graphemes", () => {
    expect(codes("Start", "Commencer", 5)).toEqual(["max_length"]);
    expect(codes("Start", "Démar", 5)).toEqual([]);
  });
  it("warns on newline, whitespace, identical and punctuation differences", () => {
    expect(codes("Line\nTwo.", "Ligne deux")).toEqual(["newline_count", "end_punctuation"]);
    expect(codes(" Hi", "Salut")).toEqual(["whitespace_edges"]);
    expect(codes("Inventory", "Inventory")).toEqual(["identical_to_source"]);
    expect(codes("OK", "OK")).toEqual([]);
  });
  it("only errors are blocking", () => {
    expect(hasBlockingIssue(runQa({ source: "Hi.", translation: "Salut" }))).toBe(false);
    expect(hasBlockingIssue(runQa({ source: "{x}", translation: "y" }))).toBe(true);
  });
});
