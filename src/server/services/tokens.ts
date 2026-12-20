import { z } from "zod";
import { effectiveLimits } from "@/lib/plans";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import { AppError, planLimit } from "../errors";
import { requireAccess } from "./access";

const TOKEN_PREFIX = "bf_";

export async function createApiToken(slug: string, userId: string, input: { name: string; canWrite: boolean }) {
  const ctx = await requireAccess(slug, userId, "manageTokens");
  if (!ctx.limits.apiAccess) throw planLimit("API access is available on paid plans");
  const name = z.string().trim().min(1).max(60).parse(input.name);
  const token = randomToken(TOKEN_PREFIX);
  await db.apiToken.create({
    data: { projectId: ctx.project.id, name, canWrite: input.canWrite, prefix: token.slice(0, 10), tokenHash: sha256(token) },
  });
  // The clear token is returned once and never stored.
  return { token };
}

export async function listApiTokens(slug: string, userId: string) {
  const ctx = await requireAccess(slug, userId, "manageTokens");
  return db.apiToken.findMany({
    where: { projectId: ctx.project.id, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, prefix: true, canWrite: true, lastUsedAt: true, createdAt: true },
  });
}

export async function revokeApiToken(slug: string, userId: string, tokenId: string) {
  const ctx = await requireAccess(slug, userId, "manageTokens");
  await db.apiToken.updateMany({ where: { id: tokenId, projectId: ctx.project.id }, data: { revokedAt: new Date() } });
}

/** Resolve a bearer token for a project slug. Throws UNAUTHORIZED on any mismatch. */
export async function authenticateApiToken(slug: string, authorization: string | null, needWrite: boolean) {
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token?.startsWith(TOKEN_PREFIX)) throw new AppError("UNAUTHORIZED", "Missing or malformed bearer token");
  const row = await db.apiToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { project: { include: { locales: { orderBy: { code: "asc" } } } } },
  });
  if (!row || row.revokedAt || row.project.slug !== slug) throw new AppError("UNAUTHORIZED", "Invalid token for this project");
  const limits = effectiveLimits(row.project.plan, row.project.subscriptionStatus);
  if (!limits.apiAccess) throw planLimit("API access is available on paid plans");
  if (needWrite && !row.canWrite) throw new AppError("FORBIDDEN", "This token is read-only");
  // Avoid a write on every CI call: refresh lastUsedAt at most once per hour.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 3_600_000) {
    await db.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  }
  return { project: row.project, limits, targetLocales: row.project.locales.map((l) => l.code) };
}
