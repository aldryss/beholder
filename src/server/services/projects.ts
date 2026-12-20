import { z } from "zod";
import { canonicalLocale, slugify } from "@/lib/locales";
import { db } from "../db";
import { AppError, planLimit } from "../errors";
import { requireAccess } from "./access";

const localeSchema = z.string().transform((v, ctx) => {
  const c = canonicalLocale(v);
  if (!c) {
    ctx.addIssue({ code: "custom", message: `"${v}" is not a valid language code` });
    return z.NEVER;
  }
  return c;
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  sourceLocale: localeSchema,
  targetLocales: z.array(localeSchema).max(100).default([]),
});

async function uniqueSlug(name: string) {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    if (!(await db.project.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw new AppError("CONFLICT", "Could not allocate a project slug");
}

export async function createProject(userId: string, input: z.input<typeof createProjectSchema>) {
  const data = createProjectSchema.parse(input);
  const targets = [...new Set(data.targetLocales)].filter((l) => l !== data.sourceLocale);
  // New projects start on FREE.
  if (targets.length > 2) throw planLimit("The Free plan allows 2 target languages");
  return db.project.create({
    data: {
      name: data.name,
      slug: await uniqueSlug(data.name),
      sourceLocale: data.sourceLocale,
      memberships: { create: { userId, role: "OWNER", locales: [] } },
      locales: { create: targets.map((code) => ({ code })) },
    },
  });
}

export async function listProjectsForUser(userId: string) {
  return db.project.findMany({
    where: { memberships: { some: { userId } } },
    orderBy: { createdAt: "desc" },
    include: { memberships: { where: { userId }, select: { role: true } }, _count: { select: { locales: true } } },
  });
}

export async function addLocale(slug: string, userId: string, code: string) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  const locale = localeSchema.parse(code);
  if (locale === ctx.project.sourceLocale) throw new AppError("VALIDATION", "This is the source language");
  if (ctx.targetLocales.includes(locale)) return;
  if (ctx.targetLocales.length >= ctx.limits.maxTargetLocales) {
    throw planLimit(`Your plan allows ${ctx.limits.maxTargetLocales} target languages`);
  }
  await db.projectLocale.create({ data: { projectId: ctx.project.id, code: locale } });
}

/** Removing a locale keeps its translations in the database; re-adding it restores them. */
export async function removeLocale(slug: string, userId: string, code: string) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  await db.projectLocale.deleteMany({ where: { projectId: ctx.project.id, code } });
}

export interface LocaleStats {
  locale: string;
  total: number;
  translated: number;
  approved: number;
  stale: number;
  needsReview: number;
}

/** Progress per target locale, computed in SQL to stay fast on large projects. */
export async function localeStats(projectId: string, locales: string[]): Promise<LocaleStats[]> {
  if (locales.length === 0) return [];
  const total = await db.stringKey.count({ where: { projectId, archivedAt: null } });
  const rows = await db.$queryRaw<
    Array<{ locale: string; translated: bigint; approved: bigint; stale: bigint; needs_review: bigint }>
  >`
    SELECT t.locale,
           COUNT(*) AS translated,
           COUNT(*) FILTER (WHERE t.status = 'APPROVED') AS approved,
           COUNT(*) FILTER (WHERE t."sourceVersion" < k.version) AS stale,
           COUNT(*) FILTER (WHERE t.status = 'NEEDS_REVIEW') AS needs_review
    FROM "Translation" t
    JOIN "StringKey" k ON k.id = t."stringKeyId"
    WHERE k."projectId" = ${projectId} AND k."archivedAt" IS NULL
    GROUP BY t.locale`;
  const byLocale = new Map(rows.map((r) => [r.locale, r]));
  return locales.map((locale) => {
    const r = byLocale.get(locale);
    return {
      locale,
      total,
      translated: Number(r?.translated ?? 0),
      approved: Number(r?.approved ?? 0),
      stale: Number(r?.stale ?? 0),
      needsReview: Number(r?.needs_review ?? 0),
    };
  });
}

export async function updateMember(slug: string, actorId: string, memberId: string, data: { role?: "MANAGER" | "REVIEWER" | "TRANSLATOR"; locales?: string[] }) {
  const ctx = await requireAccess(slug, actorId, "manageProject");
  const member = await db.membership.findFirst({ where: { id: memberId, projectId: ctx.project.id } });
  if (!member) throw new AppError("NOT_FOUND", "Member not found");
  if (member.role === "OWNER") throw new AppError("FORBIDDEN", "The owner's role cannot be changed");
  return db.membership.update({
    where: { id: member.id },
    data: { role: data.role, locales: data.locales?.map((l) => localeSchema.parse(l)) },
  });
}

export async function removeMember(slug: string, actorId: string, memberId: string) {
  const ctx = await requireAccess(slug, actorId, "manageProject");
  const member = await db.membership.findFirst({ where: { id: memberId, projectId: ctx.project.id } });
  if (!member) throw new AppError("NOT_FOUND", "Member not found");
  if (member.role === "OWNER") throw new AppError("FORBIDDEN", "The owner cannot be removed");
  await db.membership.delete({ where: { id: member.id } });
}
