export type PlanId = "FREE" | "COMMUNITY" | "PRO";

export interface PlanLimits {
  maxSessions: number;
  maxRooms: number;
  maxExhibitors: number;
  push: boolean;
  branding: boolean;
  analytics: boolean;
  /** Price in the smallest currency unit, identical in USD and EUR. */
  priceCents: number;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  FREE: { maxSessions: 40, maxRooms: 3, maxExhibitors: 30, push: false, branding: false, analytics: false, priceCents: 0 },
  COMMUNITY: { maxSessions: 400, maxRooms: 25, maxExhibitors: 300, push: true, branding: true, analytics: true, priceCents: 39_000 },
  PRO: { maxSessions: Infinity, maxRooms: Infinity, maxExhibitors: Infinity, push: true, branding: true, analytics: true, priceCents: 99_000 },
};

export const PLAN_ORDER: PlanId[] = ["FREE", "COMMUNITY", "PRO"];

export interface EventCounts {
  sessions: number;
  rooms: number;
  exhibitors: number;
}

/** Reasons an event cannot be published on its plan (empty = publishable). */
export function publishBlockers(plan: PlanId, counts: EventCounts): string[] {
  const l = PLANS[plan];
  const out: string[] = [];
  if (counts.sessions > l.maxSessions) out.push(`${counts.sessions} sessions, your plan allows ${l.maxSessions}`);
  if (counts.rooms > l.maxRooms) out.push(`${counts.rooms} rooms, your plan allows ${l.maxRooms}`);
  if (counts.exhibitors > l.maxExhibitors) out.push(`${counts.exhibitors} exhibitors, your plan allows ${l.maxExhibitors}`);
  return out;
}

/** Cheapest plan that fits the event. */
export function recommendedPlan(counts: EventCounts): PlanId {
  return PLAN_ORDER.find((p) => publishBlockers(p, counts).length === 0) ?? "PRO";
}
