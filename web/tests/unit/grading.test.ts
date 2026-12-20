import { describe, expect, it } from "vitest";
import { centeringCap, estimateGrade, selfReportCap, wearCap } from "@/lib/grading/model";
import { bestOption, declaredValue, evaluate, evaluateBatch, pickTier, priceForGrade, DEFAULT_COSTS } from "@/lib/grading/ev";
import { NO_DEFECTS, type VisionResult } from "@/lib/grading/measurements";

const side = (lr: number, tb: number, corner = 0, issues: Array<"blurry" | "glare" | "low_resolution"> = []) => ({
  cardFound: true,
  quality: { blurScore: 300, glareRatio: 0, cardWidthPx: 900, issues },
  centering: { leftMm: 3, rightMm: 3, topMm: 3, bottomMm: 3, lr, tb },
  wear: { reliable: true, corners: { topLeft: corner, topRight: 0, bottomRight: 0, bottomLeft: 0 }, edges: { top: 0, bottom: 0, left: 0, right: 0 } },
});
const vision = (front = side(0.52, 0.51), back: ReturnType<typeof side> | null = side(0.6, 0.55)): VisionResult => ({ modelVersion: "cv-0.1.0", front, back });
const sum = (d: Record<string, number | undefined>) => Object.values(d).reduce<number>((a, b) => a + (b ?? 0), 0);

describe("caps", () => {
  it("applies company centering standards on front and back", () => {
    expect(centeringCap("PSA", 0.54, 0.7)).toBe(10);
    expect(centeringCap("PSA", 0.58, 0.7)).toBe(9);
    expect(centeringCap("PSA", 0.54, 0.85)).toBe(9); // back too off-centre for a 10
    expect(centeringCap("BGS", 0.54, 0.7)).toBe(9); // BGS 10 needs perfect centering
    expect(centeringCap("PSA", 0.95, null)).toBe(1);
  });
  it("caps by whitening only when wear is measurable", () => {
    expect(wearCap(side(0.5, 0.5, 0))).toBe(10);
    expect(wearCap(side(0.5, 0.5, 0.05))).toBe(8);
    expect(wearCap({ ...side(0.5, 0.5, 0.5), wear: { ...side(0.5, 0.5, 0.5).wear, reliable: false } })).toBe(10);
  });
  it("caps by reported defects", () => {
    expect(selfReportCap({ ...NO_DEFECTS, surfaceScratches: true, crease: true })).toEqual({ cap: 5, reasons: ["crease reported", "surface scratches reported"] });
  });
});

describe("estimateGrade", () => {
  it("returns a normalised distribution centred on the most likely grade", () => {
    const e = estimateGrade(vision(), NO_DEFECTS, "PSA");
    expect(e.mostLikely).toBe(10);
    expect(e.confidence).toBe("high");
    expect(sum(e.distribution)).toBeCloseTo(1, 3);
    expect(e.distribution[10]).toBeGreaterThan(e.distribution[9]!);
  });
  it("keeps upside when centering is near a threshold", () => {
    const near = estimateGrade(vision(side(0.56, 0.52), side(0.6, 0.6)), NO_DEFECTS, "PSA");
    const far = estimateGrade(vision(side(0.59, 0.52), side(0.6, 0.6)), NO_DEFECTS, "PSA");
    expect(near.mostLikely).toBe(9);
    expect(near.distribution[10]).toBeGreaterThan(far.distribution[10] ?? 0);
    expect(near.limitingFactors[0]).toMatch(/centering front 56\/44/);
  });
  it("widens uncertainty with poor photos and missing back", () => {
    const poor = estimateGrade(vision(side(0.52, 0.51, 0, ["blurry", "glare"]), null), NO_DEFECTS, "PSA");
    expect(poor.confidence).toBe("low");
    expect(poor.distribution[10]!).toBeLessThan(estimateGrade(vision(), NO_DEFECTS, "PSA").distribution[10]!);
  });
  it("lets reported defects dominate", () => {
    expect(estimateGrade(vision(), { ...NO_DEFECTS, crease: true }, "PSA").mostLikely).toBe(5);
  });
});

describe("prices and tiers", () => {
  const prices = { rawCents: 4000, graded: { 10: 40000, 9: 9000, 8: 5000 } };
  it("interpolates missing grades conservatively", () => {
    expect(priceForGrade(prices, 9)).toBe(9000);
    expect(priceForGrade({ rawCents: 4000, graded: { 10: 40000, 8: 5000 } }, 9)).toBe(5000);
    expect(priceForGrade(prices, 6)).toBe(4000);
    expect(priceForGrade({ rawCents: 4000, graded: { 9: 9000 } }, 10)).toBe(9000);
  });
  it("declares the highest likely value and picks the cheapest tier that accepts it", () => {
    expect(declaredValue({ 10: 0.2, 9: 0.6, 8: 0.2 }, prices)).toBe(40000);
    expect(declaredValue({ 10: 0.05, 9: 0.75, 8: 0.2 }, prices)).toBe(9000);
    expect(pickTier("PSA", 40000)?.id).toBe("value-bulk");
    expect(pickTier("PSA", 120000)?.id).toBe("regular");
    expect(pickTier("PSA", 120000, "value")).toBeNull();
    expect(pickTier("PSA", 5_000_000)).toBeNull();
  });
});

describe("evaluate", () => {
  it("recommends grading a likely gem with a big 10 premium", () => {
    const r = evaluate("PSA", { 10: 0.55, 9: 0.3, 8: 0.15 }, { rawCents: 4000, graded: { 10: 40000, 9: 9000, 8: 5000 } });
    expect(r.recommendation).toBe("SUBMIT");
    expect(r.gainCents).toBeGreaterThan(10000);
    expect(r.notes.some((n) => /sample values/.test(n))).toBe(true);
  });
  it("advises keeping raw when grading costs more than the premium", () => {
    const r = evaluate("PSA", { 9: 0.6, 8: 0.4 }, { rawCents: 2000, graded: { 10: 6000, 9: 3000, 8: 2000 } });
    expect(r.recommendation).toBe("KEEP_RAW");
    expect(r.gainCents).toBeLessThan(0);
    expect(r.probabilityOfLoss).toBe(1);
  });
  it("asks for a quote instead of advising to keep raw when no tier fits the value", () => {
    const r = evaluate("PSA", { 10: 0.9, 9: 0.1 }, { rawCents: 100000, graded: { 10: 5_000_000, 9: 800000 } });
    expect(r.recommendation).toBe("NEED_FEE");
    expect(r.notes[0]).toMatch(/ask PSA for a quote/);
    expect(bestOption([r])).toBeNull();
  });
  it("asks for prices when none are known", () => {
    expect(evaluate("PSA", { 10: 1 }, { rawCents: 1000, graded: {} }).recommendation).toBe("NEED_PRICES");
  });
  it("flags lottery tickets: positive EV but probable loss", () => {
    const r = evaluate("PSA", { 10: 0.3, 9: 0.7 }, { rawCents: 5000, graded: { 10: 60000, 9: 5000 } }, DEFAULT_COSTS);
    expect(r.gainCents).toBeGreaterThan(0);
    expect(r.probabilityOfLoss).toBe(0.7);
    expect(r.recommendation).toBe("BORDERLINE");
  });
  it("honours fee overrides and picks the best company", () => {
    const d = { 10: 0.5, 9: 0.5 };
    const p = { rawCents: 3000, graded: { 10: 20000, 9: 6000 } };
    const psa = evaluate("PSA", d, p);
    const cheap = evaluate("CGC", d, p, DEFAULT_COSTS, { feeOverrideCents: 500 });
    expect(cheap.feeCents).toBe(500);
    expect(bestOption([psa, cheap])?.company).toBe("CGC");
  });
});

describe("evaluateBatch", () => {
  it("amortises one shipment across cards", () => {
    const card = { distribution: { 10: 0.5, 9: 0.5 }, prices: { rawCents: 3000, graded: { 10: 15000, 9: 5000 } } };
    const solo = evaluateBatch("PSA", [{ id: "a", ...card }], 6000);
    const batch = evaluateBatch("PSA", Array.from({ length: 10 }, (_, i) => ({ id: String(i), ...card })), 6000);
    expect(batch.shippingPerCardCents).toBe(600);
    expect(batch.results[0]!.result.gainCents).toBeGreaterThan(solo.results[0]!.result.gainCents);
  });
});
