/** Format cents in the user's currency. */
export function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: Math.abs(cents) >= 100_000 ? 0 : 2 }).format(cents / 100);
}

export const VERDICT_LABEL = {
  SUBMIT: "Worth grading",
  BORDERLINE: "Borderline",
  KEEP_RAW: "Keep it raw",
  NEED_PRICES: "Enter graded prices",
  NEED_FEE: "Ask for a quote",
} as const;
