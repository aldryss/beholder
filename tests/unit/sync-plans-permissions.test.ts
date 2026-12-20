import { describe, expect, it } from "vitest";
import { canonicalLocale, slugify } from "@/lib/locales";
import { can, canWorkOnLocale, statusAfterSave } from "@/lib/permissions";
import { effectiveLimits, PLAN_LIMITS } from "@/lib/plans";
import { activeKeyCountAfter, planSync, type ExistingKey } from "@/lib/sync";

const existing: ExistingKey[] = [
  { id: "1", key: "a", sourceText: "A", description: null, archived: false },
  { id: "2", key: "b", sourceText: "B", description: "old", archived: false },
  { id: "3", key: "c", sourceText: "C", description: null, archived: false },
  { id: "4", key: "z", sourceText: "Z", description: null, archived: true },
];

describe("planSync", () => {
  it("computes create / text update / meta update / archive / unchanged", () => {
    const plan = planSync(
      existing,
      [
        { key: "a", sourceText: "A" },
        { key: "b", sourceText: "B", description: "new" },
        { key: "c", sourceText: "C changed" },
        { key: "z", sourceText: "Z" },
        { key: "d", sourceText: "D" },
      ],
      { archiveMissing: true },
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.create).toEqual([{ key: "d", sourceText: "D", position: 4 }]);
    expect(plan.updateText).toEqual([{ id: "3", key: "c", sourceText: "C changed", position: 2, unarchive: false }]);
    expect(plan.updateMeta).toEqual([
      { id: "2", description: "new", position: 1, unarchive: false },
      { id: "4", position: 3, unarchive: true },
    ]);
    expect(plan.archive).toEqual([]);
  });

  it("archives missing keys only when asked", () => {
    const incoming = [{ key: "a", sourceText: "A" }];
    expect(planSync(existing, incoming, { archiveMissing: true }).archive.map((k) => k.key)).toEqual(["b", "c"]);
    expect(planSync(existing, incoming, { archiveMissing: false }).archive).toEqual([]);
  });

  it("rejects duplicate keys", () => {
    expect(() => planSync([], [{ key: "x", sourceText: "1" }, { key: "x", sourceText: "2" }], { archiveMissing: false })).toThrow(
      /Duplicate/,
    );
  });

  it("counts active keys after apply", () => {
    const plan = planSync(existing, [{ key: "z", sourceText: "Z" }, { key: "new", sourceText: "N" }], { archiveMissing: true });
    // a, b, c archived; z unarchived; new created
    expect(activeKeyCountAfter(existing, plan)).toBe(2);
  });
});

describe("plans", () => {
  it("falls back to free limits when a paid subscription is canceled", () => {
    expect(effectiveLimits("INDIE", "CANCELED")).toBe(PLAN_LIMITS.FREE);
    expect(effectiveLimits("INDIE", "PAST_DUE")).toBe(PLAN_LIMITS.INDIE);
  });
});

describe("permissions", () => {
  it("follows the role matrix", () => {
    expect(can("TRANSLATOR", "translate")).toBe(true);
    expect(can("TRANSLATOR", "review")).toBe(false);
    expect(can("MANAGER", "billing")).toBe(false);
    expect(can("REVIEWER", "review")).toBe(true);
  });
  it("restricts locales for translators but not managers", () => {
    expect(canWorkOnLocale({ role: "TRANSLATOR", locales: ["de"] }, "fr")).toBe(false);
    expect(canWorkOnLocale({ role: "TRANSLATOR", locales: [] }, "fr")).toBe(true);
    expect(canWorkOnLocale({ role: "MANAGER", locales: ["de"] }, "fr")).toBe(true);
  });
  it("keeps approval when a reviewer edits", () => {
    expect(statusAfterSave("REVIEWER", "APPROVED")).toBe("APPROVED");
    expect(statusAfterSave("TRANSLATOR", "APPROVED")).toBe("NEEDS_REVIEW");
    expect(statusAfterSave("OWNER", null)).toBe("NEEDS_REVIEW");
  });
});

describe("locales", () => {
  it("canonicalises tags", () => {
    expect(canonicalLocale("pt_br")).toBe("pt-BR");
    expect(canonicalLocale("zh-hans")).toBe("zh-Hans");
    expect(canonicalLocale("not a locale")).toBeNull();
  });
  it("slugifies", () => {
    expect(slugify("Ça Roule! Deluxe")).toBe("ca-roule-deluxe");
  });
});
