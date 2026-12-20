/**
 * Grading companies: centering standards and service tiers.
 *
 * ⚠️ These values are APPROXIMATIONS of publicly documented standards and SAMPLE fee
 * schedules. Grading companies change prices and tiers several times a year. They must be
 * verified against each company's website before production and kept up to date
 * (see docs/specs-techniques.md §5). Users can override the fee of any analysis.
 */

export type CompanyId = "PSA" | "BGS" | "CGC" | "SGC";
export const COMPANY_IDS: CompanyId[] = ["PSA", "BGS", "CGC", "SGC"];

/** Integer grades only in the MVP (half grades: V1). */
export const GRADES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;
export type Grade = (typeof GRADES)[number];

export interface CenteringRule {
  grade: Grade;
  /** Maximum larger-share ratio allowed on the front, e.g. 0.55 for 55/45. */
  front: number;
  back: number;
}

export interface ServiceTier {
  id: string;
  name: string;
  feeCents: number;
  /** Maximum declared value accepted by the tier. */
  maxDeclaredCents: number;
  turnaroundDays: number;
}

export interface Company {
  id: CompanyId;
  name: string;
  /** Ordered from best grade to worst; the first rule satisfied gives the centering cap. */
  centering: CenteringRule[];
  tiers: ServiceTier[];
  /** When the fee table was last checked against the company's website. */
  feesAsOf: string;
  feesVerified: boolean;
}

const usd = (dollars: number) => Math.round(dollars * 100);

export const COMPANIES: Record<CompanyId, Company> = {
  PSA: {
    id: "PSA",
    name: "PSA",
    centering: [
      { grade: 10, front: 0.55, back: 0.75 },
      { grade: 9, front: 0.6, back: 0.9 },
      { grade: 8, front: 0.65, back: 0.9 },
      { grade: 7, front: 0.7, back: 0.9 },
      { grade: 6, front: 0.8, back: 0.9 },
      { grade: 5, front: 0.85, back: 0.9 },
      { grade: 4, front: 0.85, back: 0.9 },
      { grade: 3, front: 0.9, back: 0.9 },
    ],
    tiers: [
      { id: "value-bulk", name: "Value Bulk", feeCents: usd(21.99), maxDeclaredCents: usd(499), turnaroundDays: 95 },
      { id: "value", name: "Value", feeCents: usd(32.99), maxDeclaredCents: usd(499), turnaroundDays: 65 },
      { id: "regular", name: "Regular", feeCents: usd(79.99), maxDeclaredCents: usd(1499), turnaroundDays: 20 },
      { id: "express", name: "Express", feeCents: usd(149), maxDeclaredCents: usd(2499), turnaroundDays: 10 },
      { id: "super-express", name: "Super Express", feeCents: usd(299), maxDeclaredCents: usd(4999), turnaroundDays: 5 },
      { id: "walk-through", name: "Walk-Through", feeCents: usd(499), maxDeclaredCents: usd(9999), turnaroundDays: 3 },
      { id: "premium", name: "Premium", feeCents: usd(999), maxDeclaredCents: usd(24999), turnaroundDays: 3 },
    ],
    feesAsOf: "2025-06",
    feesVerified: false,
  },
  BGS: {
    id: "BGS",
    name: "Beckett (BGS)",
    centering: [
      { grade: 10, front: 0.5, back: 0.55 },
      { grade: 9, front: 0.6, back: 0.8 },
      { grade: 8, front: 0.7, back: 0.9 },
      { grade: 7, front: 0.75, back: 0.95 },
      { grade: 6, front: 0.8, back: 1 },
      { grade: 5, front: 0.85, back: 1 },
    ],
    tiers: [
      { id: "base", name: "Base", feeCents: usd(24.95), maxDeclaredCents: usd(499), turnaroundDays: 60 },
      { id: "standard", name: "Standard", feeCents: usd(39.95), maxDeclaredCents: usd(999), turnaroundDays: 30 },
      { id: "express", name: "Express", feeCents: usd(99.95), maxDeclaredCents: usd(2499), turnaroundDays: 10 },
      { id: "premium", name: "Premium", feeCents: usd(249.95), maxDeclaredCents: usd(9999), turnaroundDays: 5 },
    ],
    feesAsOf: "2025-06",
    feesVerified: false,
  },
  CGC: {
    id: "CGC",
    name: "CGC Cards",
    centering: [
      { grade: 10, front: 0.55, back: 0.75 },
      { grade: 9, front: 0.6, back: 0.8 },
      { grade: 8, front: 0.65, back: 0.85 },
      { grade: 7, front: 0.7, back: 0.9 },
      { grade: 6, front: 0.8, back: 0.95 },
      { grade: 5, front: 0.85, back: 1 },
    ],
    tiers: [
      { id: "bulk", name: "Bulk", feeCents: usd(15), maxDeclaredCents: usd(500), turnaroundDays: 50 },
      { id: "standard", name: "Standard", feeCents: usd(30), maxDeclaredCents: usd(1000), turnaroundDays: 20 },
      { id: "express", name: "Express", feeCents: usd(65), maxDeclaredCents: usd(3000), turnaroundDays: 5 },
      { id: "walk-through", name: "Walk-Through", feeCents: usd(150), maxDeclaredCents: usd(10000), turnaroundDays: 3 },
    ],
    feesAsOf: "2025-06",
    feesVerified: false,
  },
  SGC: {
    id: "SGC",
    name: "SGC",
    centering: [
      { grade: 10, front: 0.55, back: 0.7 },
      { grade: 9, front: 0.6, back: 0.8 },
      { grade: 8, front: 0.65, back: 0.85 },
      { grade: 7, front: 0.7, back: 0.9 },
      { grade: 6, front: 0.8, back: 0.95 },
      { grade: 5, front: 0.85, back: 1 },
    ],
    tiers: [
      { id: "standard", name: "Standard", feeCents: usd(15), maxDeclaredCents: usd(1500), turnaroundDays: 15 },
      { id: "express", name: "Express", feeCents: usd(50), maxDeclaredCents: usd(5000), turnaroundDays: 3 },
      { id: "high-value", name: "High Value", feeCents: usd(150), maxDeclaredCents: usd(25000), turnaroundDays: 3 },
    ],
    feesAsOf: "2025-06",
    feesVerified: false,
  },
};
