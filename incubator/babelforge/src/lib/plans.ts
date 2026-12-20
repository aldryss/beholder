export type PlanId = "FREE" | "INDIE" | "STUDIO";

export interface PlanLimits {
  maxKeys: number;
  maxTargetLocales: number;
  maxMembers: number;
  apiAccess: boolean;
  screenshots: boolean;
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  FREE: { maxKeys: 500, maxTargetLocales: 2, maxMembers: 5, apiAccess: false, screenshots: false },
  INDIE: { maxKeys: 10_000, maxTargetLocales: 15, maxMembers: Infinity, apiAccess: true, screenshots: true },
  STUDIO: { maxKeys: 100_000, maxTargetLocales: Infinity, maxMembers: Infinity, apiAccess: true, screenshots: true },
};

/**
 * A plan whose subscription is not active falls back to FREE limits for new additions.
 * Existing data is never deleted.
 */
export function effectiveLimits(plan: PlanId, subscriptionStatus: "ACTIVE" | "PAST_DUE" | "CANCELED"): PlanLimits {
  if (plan !== "FREE" && subscriptionStatus === "CANCELED") return PLAN_LIMITS.FREE;
  return PLAN_LIMITS[plan];
}
