import { COMPANIES, GRADES, type CompanyId, type Grade, type ServiceTier } from "./companies";

/**
 * Expected-value decision: is grading this card worth it, where, and at which tier?
 * All amounts are integers in the smallest currency unit (cents).
 */

export interface PriceInput {
  /** Current ungraded market value. */
  rawCents: number;
  /** Known sold prices for graded copies, by grade. Missing grades are interpolated conservatively. */
  graded: Partial<Record<Grade, number>>;
}

export interface CostSettings {
  /** Marketplace fee when selling (eBay ≈ 13%). Applied to raw and graded sales alike. */
  sellFeeRate: number;
  /** Shipping to and from the grader, insurance, supplies, per card. */
  shippingPerCardCents: number;
  /** Minimum net gain to recommend grading. */
  minGainCents: number;
  /** Minimum return on the money spent on grading. */
  minRoi: number;
}

export const DEFAULT_COSTS: CostSettings = { sellFeeRate: 0.13, shippingPerCardCents: 1500, minGainCents: 2000, minRoi: 0.25 };

export type Recommendation = "SUBMIT" | "BORDERLINE" | "KEEP_RAW" | "NEED_PRICES" | "NEED_FEE";

export interface EvResult {
  company: CompanyId;
  tier: ServiceTier | null;
  declaredValueCents: number;
  feeCents: number;
  costCents: number;
  expectedGradedNetCents: number;
  rawNetCents: number;
  gainCents: number;
  roi: number;
  /** Probability that grading ends up worse than selling raw. */
  probabilityOfLoss: number;
  recommendation: Recommendation;
  notes: string[];
}

/**
 * Price for a grade: the known price, otherwise the nearest known lower grade's price.
 * Below every known grade, a low-grade slab is assumed to sell at most at the raw value (no premium).
 * Above every known grade, the best known price is used (never extrapolated upward).
 */
export function priceForGrade(prices: PriceInput, grade: Grade): number {
  const known = GRADES.filter((g) => prices.graded[g] !== undefined);
  if (prices.graded[grade] !== undefined) return prices.graded[grade]!;
  const lower = known.find((g) => g < grade);
  if (lower !== undefined) return prices.graded[lower]!;
  const higher = [...known].reverse().find((g) => g > grade);
  return higher !== undefined ? Math.min(prices.graded[higher]!, prices.rawCents) : prices.rawCents;
}

/**
 * Declared value drives the tier (graders upcharge when the graded value exceeds it).
 * Conservative: the highest price among grades with at least 15% probability.
 */
export function declaredValue(distribution: Partial<Record<Grade, number>>, prices: PriceInput): number {
  const likely = GRADES.filter((g) => (distribution[g] ?? 0) >= 0.15);
  return Math.max(prices.rawCents, ...likely.map((g) => priceForGrade(prices, g)));
}

export function pickTier(company: CompanyId, declaredCents: number, forcedTierId?: string): ServiceTier | null {
  const tiers = COMPANIES[company].tiers;
  if (forcedTierId) {
    const t = tiers.find((x) => x.id === forcedTierId);
    return t && t.maxDeclaredCents >= declaredCents ? t : null;
  }
  return [...tiers].sort((a, b) => a.feeCents - b.feeCents).find((t) => t.maxDeclaredCents >= declaredCents) ?? null;
}

export function evaluate(
  company: CompanyId,
  distribution: Partial<Record<Grade, number>>,
  prices: PriceInput,
  costs: CostSettings = DEFAULT_COSTS,
  opts: { tierId?: string; feeOverrideCents?: number; shippingOverrideCents?: number } = {},
): EvResult {
  const notes: string[] = [];
  const hasGradedPrices = Object.keys(prices.graded).length > 0;
  const declared = declaredValue(distribution, prices);
  const tier = pickTier(company, declared, opts.tierId);
  const fee = opts.feeOverrideCents ?? tier?.feeCents ?? 0;
  if (!tier && opts.feeOverrideCents === undefined) {
    notes.push(`No listed ${company} tier accepts a declared value of ${(declared / 100).toFixed(0)}: ask ${company} for a quote and enter the fee`);
  }
  if (!COMPANIES[company].feesVerified && opts.feeOverrideCents === undefined) notes.push(`${company} fees are sample values as of ${COMPANIES[company].feesAsOf}: verify before submitting`);
  const shipping = opts.shippingOverrideCents ?? costs.shippingPerCardCents;
  const cost = fee + shipping;
  const keep = 1 - costs.sellFeeRate;

  let expected = 0;
  let pLoss = 0;
  const rawNet = Math.round(prices.rawCents * keep);
  for (const g of GRADES) {
    const p = distribution[g] ?? 0;
    if (!p) continue;
    const net = priceForGrade(prices, g) * keep;
    expected += p * net;
    if (net - cost < rawNet) pLoss += p;
  }
  const expectedNet = Math.round(expected);
  const gain = expectedNet - rawNet - cost;
  const roi = cost > 0 ? gain / cost : 0;

  let recommendation: Recommendation;
  if (!hasGradedPrices) recommendation = "NEED_PRICES";
  // No public tier for this value: not a reason to keep raw, but the fee must come from the company.
  else if (!tier && opts.feeOverrideCents === undefined) recommendation = "NEED_FEE";
  else if (gain >= costs.minGainCents && roi >= costs.minRoi && pLoss <= 0.5) recommendation = "SUBMIT";
  else if (gain > 0) recommendation = "BORDERLINE";
  else recommendation = "KEEP_RAW";
  if (pLoss > 0.5 && gain > 0) notes.push("Positive on average but more likely than not to lose money: only for collectors who can absorb variance");

  return {
    company,
    tier,
    declaredValueCents: declared,
    feeCents: fee,
    costCents: cost,
    expectedGradedNetCents: expectedNet,
    rawNetCents: rawNet,
    gainCents: gain,
    roi: Math.round(roi * 100) / 100,
    probabilityOfLoss: Math.round(pLoss * 1000) / 1000,
    recommendation,
    notes,
  };
}

/** Best option across companies with prices: highest expected gain. */
export function bestOption(results: EvResult[]): EvResult | null {
  const priced = results.filter((r) => r.recommendation !== "NEED_PRICES" && r.recommendation !== "NEED_FEE");
  return priced.sort((a, b) => b.gainCents - a.gainCents)[0] ?? null;
}

/**
 * Batch submission: one shipment (to and back) shared by every card, so marginal cards can
 * become worth sending in a batch. Returns per-card results with amortised shipping.
 */
export function evaluateBatch(
  company: CompanyId,
  cards: Array<{ id: string; distribution: Partial<Record<Grade, number>>; prices: PriceInput }>,
  shipmentCents: number,
  costs: CostSettings = DEFAULT_COSTS,
  tierId?: string,
) {
  const perCard = cards.length ? Math.round(shipmentCents / cards.length) : 0;
  const results = cards.map((c) => ({ id: c.id, result: evaluate(company, c.distribution, c.prices, costs, { tierId, shippingOverrideCents: perCard }) }));
  return {
    shippingPerCardCents: perCard,
    totalFeesCents: results.reduce((s, r) => s + r.result.feeCents, 0),
    totalGainCents: results.reduce((s, r) => s + r.result.gainCents, 0),
    results,
  };
}
