import { COMPANIES, type CompanyId, type Grade } from "./companies";
import type { SelfReport, SideMeasurement, VisionResult } from "./measurements";

/**
 * Grade estimation model "heuristic-v0".
 *
 * Turns objective measurements into a probability distribution of grades per company:
 * 1. Centering cap from the company's published standards (front and back).
 * 2. Wear cap from corner/edge whitening.
 * 3. Cap from defects the user reports (surface defects are not measured from photos).
 * 4. Uncertainty spread around the most likely grade, wider when photos are poor.
 *
 * This is deliberately simple and transparent. Thresholds are to be recalibrated against
 * recorded outcomes (actual grades), see docs/specs-techniques.md §4.
 */
export const MODEL_VERSION = "heuristic-v0";

/** Measurement error of the vision worker on centering ratios (≈ ±2 points). */
const CENTERING_TOLERANCE = 0.015;

export type Confidence = "high" | "medium" | "low";

export interface GradeEstimate {
  company: CompanyId;
  mostLikely: Grade;
  distribution: Partial<Record<Grade, number>>;
  confidence: Confidence;
  /** Human-readable reasons for the caps, shown to the user. */
  limitingFactors: string[];
}

const worst = (c: NonNullable<SideMeasurement["centering"]>) => Math.max(c.lr, c.tb);
const pct = (r: number) => `${Math.round(r * 100)}/${Math.round((1 - r) * 100)}`;

export function centeringCap(company: CompanyId, front: number | null, back: number | null): Grade {
  for (const rule of COMPANIES[company].centering) {
    if ((front === null || front <= rule.front) && (back === null || back <= rule.back)) return rule.grade;
  }
  return 1;
}

/** Worst corner whitening, and worst edge (edges weigh less: they are longer). */
export function wearCap(side: SideMeasurement | null): Grade {
  if (!side?.wear?.reliable) return 10;
  const corner = Math.max(...Object.values(side.wear.corners));
  const edge = Math.max(...Object.values(side.wear.edges)) * 2;
  const w = Math.max(corner, edge);
  if (w <= 0.01) return 10;
  if (w <= 0.03) return 9;
  if (w <= 0.07) return 8;
  if (w <= 0.15) return 7;
  if (w <= 0.3) return 6;
  return 5;
}

export function selfReportCap(r: SelfReport): { cap: Grade; reasons: string[] } {
  const caps: Array<[boolean, Grade, string]> = [
    [r.crease, 5, "crease reported"],
    [r.stainsOrDents, 6, "stains or dents reported"],
    [r.surfaceScratches, 8, "surface scratches reported"],
    [r.printLines, 9, "print lines reported"],
  ];
  const active = caps.filter(([on]) => on);
  return { cap: active.reduce<Grade>((m, [, g]) => (g < m ? g : m), 10), reasons: active.map(([, , why]) => why) };
}

export function confidenceOf(v: VisionResult): Confidence {
  const sides = [v.front, v.back].filter((s): s is SideMeasurement => s !== null);
  const issues = sides.flatMap((s) => s.quality?.issues ?? []);
  const measured = sides.filter((s) => s.cardFound && s.centering).length;
  const wearOk = sides.some((s) => s.wear?.reliable);
  if (issues.length === 0 && measured === 2 && wearOk) return "high";
  if (issues.length <= 1 && measured >= 1) return "medium";
  return "low";
}

const SPREAD: Record<Confidence, { at: number; minus1: number; minus2: number; plus1: number }> = {
  high: { at: 0.55, minus1: 0.25, minus2: 0.08, plus1: 0.05 },
  medium: { at: 0.45, minus1: 0.3, minus2: 0.12, plus1: 0.05 },
  low: { at: 0.35, minus1: 0.3, minus2: 0.17, plus1: 0.05 },
};

const clampGrade = (g: number): Grade => Math.min(10, Math.max(1, Math.round(g))) as Grade;

export function estimateGrade(v: VisionResult, report: SelfReport, company: CompanyId): GradeEstimate {
  const front = v.front.centering ? worst(v.front.centering) : null;
  const back = v.back?.centering ? worst(v.back.centering) : null;
  const reasons: string[] = [];

  const cCap = centeringCap(company, front, back);
  // If a slightly better measurement would clear the next threshold, keep some probability above.
  const optimisticCap = centeringCap(company, front === null ? null : Math.max(0.5, front - CENTERING_TOLERANCE), back === null ? null : Math.max(0.5, back - CENTERING_TOLERANCE));
  if (cCap < 10) reasons.push(`centering ${front !== null ? `front ${pct(front)}` : ""}${back !== null ? ` back ${pct(back)}` : ""}`.trim() + ` caps at ${cCap}`);
  if (front === null) reasons.push("front centering could not be measured");

  const wCap = Math.min(wearCap(v.front), wearCap(v.back)) as Grade;
  if (wCap < 10) reasons.push(`corner/edge whitening caps at ${wCap}`);

  const s = selfReportCap(report);
  reasons.push(...s.reasons);

  const mostLikely = Math.min(cCap, wCap, s.cap) as Grade;
  const confidence = confidenceOf(v);
  const spread = SPREAD[confidence];
  const dist = new Map<Grade, number>();
  const add = (g: number, p: number) => {
    const k = clampGrade(g);
    dist.set(k, (dist.get(k) ?? 0) + p);
  };
  // Upside exists only when the measured caps are not hard limits (centering near a threshold).
  const nearThreshold = optimisticCap > cCap && mostLikely === cCap;
  const plus = mostLikely < 10 ? spread.plus1 + (nearThreshold ? 0.15 : 0) : 0;
  add(mostLikely, spread.at - (nearThreshold ? 0.15 : 0) + (mostLikely === 10 ? spread.plus1 : 0));
  if (plus) add(mostLikely + 1, plus);
  add(mostLikely - 1, spread.minus1);
  add(mostLikely - 2, spread.minus2);
  const used = [...dist.values()].reduce((a, b) => a + b, 0);
  add(mostLikely - 3, Math.max(0, 1 - used));

  const distribution: Partial<Record<Grade, number>> = {};
  for (const [g, p] of [...dist.entries()].sort((a, b) => b[0] - a[0])) distribution[g] = Math.round(p * 1000) / 1000;
  return { company, mostLikely, distribution, confidence, limitingFactors: reasons };
}
