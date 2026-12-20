import { can, canWorkOnLocale, type Action } from "@/lib/permissions";
import { effectiveLimits, type PlanLimits } from "@/lib/plans";
import { db } from "../db";
import { forbidden, notFound } from "../errors";

export type ProjectContext = Awaited<ReturnType<typeof requireAccess>>;

/**
 * Load a project by slug and check the user's membership for an action (and optionally a locale).
 * Non-members get NOT_FOUND so project existence is not leaked.
 */
export async function requireAccess(slug: string, userId: string, action: Action, locale?: string) {
  const project = await db.project.findUnique({
    where: { slug },
    include: { locales: { orderBy: { code: "asc" } }, memberships: { where: { userId } } },
  });
  const membership = project?.memberships[0];
  if (!project || !membership) throw notFound("Project");
  if (!can(membership.role, action)) throw forbidden();
  if (locale !== undefined) {
    if (!project.locales.some((l) => l.code === locale)) throw notFound(`Locale ${locale}`);
    if (!canWorkOnLocale(membership, locale)) throw forbidden(`You are not assigned to ${locale}`);
  }
  const limits: PlanLimits = effectiveLimits(project.plan, project.subscriptionStatus);
  return { project, membership, limits, targetLocales: project.locales.map((l) => l.code) };
}
