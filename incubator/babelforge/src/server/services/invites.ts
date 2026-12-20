import { z } from "zod";
import { canonicalLocale } from "@/lib/locales";
import { effectiveLimits } from "@/lib/plans";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import { AppError, planLimit } from "../errors";
import { requireAccess } from "./access";

const INVITE_TTL_MS = 14 * 24 * 3600 * 1000;

export const createInviteSchema = z.object({
  role: z.enum(["MANAGER", "REVIEWER", "TRANSLATOR"]),
  locales: z.array(z.string()).default([]),
  maxUses: z.number().int().min(1).max(500).default(50),
});

export async function createInvite(slug: string, userId: string, input: z.input<typeof createInviteSchema>) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  const data = createInviteSchema.parse(input);
  const locales = data.locales.map((l) => canonicalLocale(l) ?? "");
  if (locales.some((l) => !ctx.targetLocales.includes(l))) {
    throw new AppError("VALIDATION", "Invites can only target languages of this project");
  }
  const token = randomToken("", 18);
  await db.invite.create({
    data: {
      projectId: ctx.project.id,
      tokenHash: sha256(token),
      role: data.role,
      locales: data.role === "MANAGER" ? [] : locales,
      maxUses: data.maxUses,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    },
  });
  return { token, url: `${process.env.APP_URL ?? "http://localhost:3000"}/invite/${token}` };
}

export async function listInvites(slug: string, userId: string) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  return db.invite.findMany({
    where: { projectId: ctx.project.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, role: true, locales: true, uses: true, maxUses: true, expiresAt: true },
  });
}

export async function revokeInvite(slug: string, userId: string, inviteId: string) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  await db.invite.updateMany({ where: { id: inviteId, projectId: ctx.project.id }, data: { revokedAt: new Date() } });
}

async function findUsableInvite(token: string) {
  const invite = await db.invite.findUnique({
    where: { tokenHash: sha256(token) },
    include: { project: { select: { id: true, slug: true, name: true, plan: true, subscriptionStatus: true } } },
  });
  if (!invite || invite.revokedAt || invite.expiresAt < new Date() || invite.uses >= invite.maxUses) {
    throw new AppError("NOT_FOUND", "This invite link is invalid or has expired");
  }
  return invite;
}

export async function previewInvite(token: string) {
  const invite = await findUsableInvite(token);
  return { projectName: invite.project.name, role: invite.role, locales: invite.locales };
}

/** Join the project. Existing members keep their membership (no downgrade by invite). */
export async function acceptInvite(token: string, userId: string) {
  const invite = await findUsableInvite(token);
  const existing = await db.membership.findUnique({ where: { projectId_userId: { projectId: invite.projectId, userId } } });
  if (existing) return { slug: invite.project.slug, alreadyMember: true };

  const limits = effectiveLimits(invite.project.plan, invite.project.subscriptionStatus);
  const members = await db.membership.count({ where: { projectId: invite.projectId } });
  if (members >= limits.maxMembers) throw planLimit("This project has reached its member limit");

  await db.$transaction(async (tx) => {
    // Conditional increment guards against concurrent over-use of the last slot.
    const updated = await tx.invite.updateMany({
      where: { id: invite.id, uses: { lt: invite.maxUses } },
      data: { uses: { increment: 1 } },
    });
    if (updated.count === 0) throw new AppError("NOT_FOUND", "This invite link is invalid or has expired");
    await tx.membership.create({ data: { projectId: invite.projectId, userId, role: invite.role, locales: invite.locales } });
  });
  return { slug: invite.project.slug, alreadyMember: false };
}
