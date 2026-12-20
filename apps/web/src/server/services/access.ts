import { PLANS, type PlanLimits } from "@conflux/core";
import { db } from "../db";
import { forbidden, notFound } from "../errors";

export type EventContext = Awaited<ReturnType<typeof requireEventAccess>>;

/**
 * Load an event the user can edit. Non-members get NOT_FOUND.
 * Archived events are read-only: `write` access is refused.
 */
export async function requireEventAccess(eventId: string, userId: string, mode: "read" | "write" | "owner" = "write") {
  const event = await db.event.findUnique({
    where: { id: eventId },
    include: { org: { include: { members: { where: { userId } } } } },
  });
  const member = event?.org.members[0];
  if (!event || !member) throw notFound("Event");
  if (mode === "owner" && member.role !== "OWNER") throw forbidden("Only organization owners can do this");
  if (mode !== "read" && event.status === "ARCHIVED") throw forbidden("This event is archived and read-only");
  const limits: PlanLimits = PLANS[event.plan];
  return { event, role: member.role, limits };
}

export async function requireOrgMember(orgId: string, userId: string) {
  const m = await db.orgMember.findUnique({ where: { orgId_userId: { orgId, userId } }, include: { org: true } });
  if (!m) throw notFound("Organization");
  return m;
}
