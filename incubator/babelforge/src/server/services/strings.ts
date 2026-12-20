import type { Prisma, TranslationStatus } from "@prisma/client";
import { z } from "zod";
import { detectFormat, FormatError, getFormat, stripBom, type FormatId, type LocalizedEntry } from "@/lib/formats";
import { statusAfterSave } from "@/lib/permissions";
import { hasBlockingIssue, runQa, type QaIssue } from "@/lib/qa";
import { activeKeyCountAfter, planSync } from "@/lib/sync";
import { db } from "../db";
import { AppError, forbidden, notFound, planLimit } from "../errors";
import { localStorage, sniffImage } from "../storage";
import { requireAccess } from "./access";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
export const PAGE_SIZE = 50;

function parseFile(fileName: string, content: string, format: string | undefined, locale: string): { format: FormatId; entries: LocalizedEntry[] } {
  if (Buffer.byteLength(content) > MAX_IMPORT_BYTES) throw new AppError("VALIDATION", "File is larger than 10 MB");
  const text = stripBom(content);
  const id = (format || detectFormat(fileName, text)) as FormatId | null;
  if (!id) throw new AppError("VALIDATION", "Could not detect the file format; please choose it explicitly");
  try {
    return { format: id, entries: getFormat(id).parse(text, locale) };
  } catch (e) {
    if (e instanceof FormatError) throw new AppError("VALIDATION", e.message);
    throw e;
  }
}

export interface SourceImportReport {
  format: FormatId;
  created: number;
  updated: number;
  unchanged: number;
  archived: number;
  /** Translations found alongside the source in multi-locale files (CSV) and imported as drafts. */
  translationsImported: number;
}

/**
 * Import or re-import the source file.
 * Keys whose source text changed get a version bump, which makes their translations stale.
 */
export async function importSource(
  slug: string,
  userId: string,
  file: { name: string; content: string },
  opts: { format?: string; archiveMissing?: boolean } = {},
): Promise<SourceImportReport> {
  const ctx = await requireAccess(slug, userId, "manageProject");
  return importSourceForProject(ctx.project.id, ctx.project.sourceLocale, ctx.targetLocales, ctx.limits.maxKeys, file, opts, userId);
}

export async function importSourceForProject(
  projectId: string,
  sourceLocale: string,
  targetLocales: string[],
  maxKeys: number,
  file: { name: string; content: string },
  opts: { format?: string; archiveMissing?: boolean },
  actorId: string | null,
): Promise<SourceImportReport> {
  const { format, entries } = parseFile(file.name, file.content, opts.format, sourceLocale);
  const incoming = entries
    .filter((e) => e.texts[sourceLocale] !== undefined)
    .map((e) => ({ key: e.key, sourceText: e.texts[sourceLocale]!, description: e.description }));
  if (incoming.length === 0) {
    throw new AppError("VALIDATION", `No source text found for "${sourceLocale}" in this file`);
  }

  const existing = await db.stringKey.findMany({
    where: { projectId },
    select: { id: true, key: true, sourceText: true, description: true, archivedAt: true },
  });
  const existingKeys = existing.map((k) => ({ ...k, archived: k.archivedAt !== null }));
  let plan;
  try {
    plan = planSync(existingKeys, incoming, { archiveMissing: opts.archiveMissing ?? true });
  } catch (e) {
    throw new AppError("VALIDATION", (e as Error).message);
  }
  const after = activeKeyCountAfter(existingKeys, plan);
  if (after > maxKeys) throw planLimit(`This import would bring the project to ${after} keys; your plan allows ${maxKeys}`);

  const now = new Date();
  let translationsImported = 0;
  await db.$transaction(
    async (tx) => {
      if (plan.create.length) {
        await tx.stringKey.createMany({
          data: plan.create.map((c) => ({
            projectId,
            key: c.key,
            sourceText: c.sourceText,
            description: c.description ?? null,
            position: c.position,
          })),
        });
      }
      for (const u of plan.updateText) {
        await tx.stringKey.update({
          where: { id: u.id },
          data: { sourceText: u.sourceText, version: { increment: 1 }, position: u.position, ...(u.unarchive ? { archivedAt: null } : {}) },
        });
      }
      for (const u of plan.updateMeta) {
        await tx.stringKey.update({
          where: { id: u.id },
          data: {
            position: u.position,
            ...(u.description !== undefined ? { description: u.description } : {}),
            ...(u.unarchive ? { archivedAt: null } : {}),
          },
        });
      }
      if (plan.archive.length) {
        await tx.stringKey.updateMany({ where: { id: { in: plan.archive.map((a) => a.id) } }, data: { archivedAt: now } });
      }

      // Multi-locale files (CSV) may carry translations: import them as drafts for missing ones only.
      const otherLocales = targetLocales.filter((l) => entries.some((e) => e.texts[l] !== undefined));
      if (otherLocales.length) {
        translationsImported = await upsertTranslations(tx, projectId, entries, otherLocales, {
          status: "NEEDS_REVIEW",
          overwrite: false,
          actorId,
        });
      }
    },
    { timeout: 60_000 },
  );

  return {
    format,
    created: plan.create.length,
    updated: plan.updateText.length,
    unchanged: plan.unchanged,
    archived: plan.archive.length,
    translationsImported,
  };
}

async function upsertTranslations(
  tx: Prisma.TransactionClient,
  projectId: string,
  entries: LocalizedEntry[],
  locales: string[],
  opts: { status: TranslationStatus; overwrite: boolean; actorId: string | null },
): Promise<number> {
  const keys = await tx.stringKey.findMany({
    where: { projectId, key: { in: entries.map((e) => e.key) } },
    select: { id: true, key: true, version: true, translations: { where: { locale: { in: locales } }, select: { locale: true } } },
  });
  const byKey = new Map(keys.map((k) => [k.key, k]));
  let count = 0;
  for (const entry of entries) {
    const k = byKey.get(entry.key);
    if (!k) continue;
    for (const locale of locales) {
      const text = entry.texts[locale];
      if (text === undefined || text === "") continue;
      const exists = k.translations.some((t) => t.locale === locale);
      if (exists && !opts.overwrite) continue;
      await tx.translation.upsert({
        where: { stringKeyId_locale: { stringKeyId: k.id, locale } },
        create: { stringKeyId: k.id, locale, text, status: opts.status, sourceVersion: k.version, translatorId: opts.actorId },
        update: { text, status: opts.status, sourceVersion: k.version, translatorId: opts.actorId },
      });
      count++;
    }
  }
  return count;
}

/** Import an existing translation file for one locale (e.g. translations done before Babelforge). */
export async function importTranslations(
  slug: string,
  userId: string,
  locale: string,
  file: { name: string; content: string },
  opts: { format?: string; status?: "NEEDS_REVIEW" | "APPROVED"; overwrite?: boolean } = {},
) {
  const ctx = await requireAccess(slug, userId, "manageProject", locale);
  const { entries } = parseFile(file.name, file.content, opts.format, locale);
  const keyCount = await db.stringKey.count({ where: { projectId: ctx.project.id, key: { in: entries.map((e) => e.key) } } });
  const imported = await db.$transaction(
    (tx) =>
      upsertTranslations(tx, ctx.project.id, entries, [locale], {
        status: opts.status ?? "NEEDS_REVIEW",
        overwrite: opts.overwrite ?? false,
        actorId: userId,
      }),
    { timeout: 60_000 },
  );
  return { imported, unknownKeys: entries.length - keyCount };
}

export const exportSchema = z.object({
  locale: z.string(),
  format: z.enum(["json-flat", "json-nested", "po", "csv-godot", "csv-unity"]),
  // Query strings carry "true"/"false"; z.coerce.boolean would turn "false" into true.
  onlyApproved: z.preprocess((v) => v === true || v === "true" || v === "1", z.boolean()).default(false),
  fallback: z.enum(["source", "empty", "omit"]).default("source"),
});
export type ExportOptions = z.input<typeof exportSchema>;

/**
 * Build an export file. For multi-locale formats `locale` may be `all`.
 * Stale translations are exported: an outdated translation beats an untranslated string.
 */
export async function exportForProject(
  project: { id: string; sourceLocale: string; slug: string },
  targetLocales: string[],
  options: ExportOptions,
): Promise<{ fileName: string; contentType: string; body: string }> {
  const opts = exportSchema.parse(options);
  const adapter = getFormat(opts.format);
  const allLocales = [project.sourceLocale, ...targetLocales];
  let locales: string[];
  if (opts.locale === "all") {
    if (!adapter.multiLocale) throw new AppError("VALIDATION", `Format ${opts.format} holds a single language; pick a locale`);
    locales = allLocales;
  } else {
    if (!allLocales.includes(opts.locale)) throw notFound(`Locale ${opts.locale}`);
    locales = adapter.multiLocale ? [project.sourceLocale, opts.locale].filter((l, i, a) => a.indexOf(l) === i) : [opts.locale];
  }

  const keys = await db.stringKey.findMany({
    where: { projectId: project.id, archivedAt: null },
    orderBy: [{ position: "asc" }, { key: "asc" }],
    select: {
      key: true,
      sourceText: true,
      description: true,
      translations: {
        where: { locale: { in: locales }, ...(opts.onlyApproved ? { status: "APPROVED" as const } : {}) },
        select: { locale: true, text: true },
      },
    },
  });

  const entries: LocalizedEntry[] = [];
  for (const k of keys) {
    const texts: Record<string, string> = {};
    for (const l of locales) {
      if (l === project.sourceLocale) {
        texts[l] = k.sourceText;
        continue;
      }
      const t = k.translations.find((tr) => tr.locale === l);
      if (t) texts[l] = t.text;
      else if (opts.fallback === "source") texts[l] = k.sourceText;
      else if (opts.fallback === "empty") texts[l] = "";
    }
    // `omit` on single-locale formats drops the key entirely when untranslated.
    if (!adapter.multiLocale && texts[locales[0]!] === undefined) continue;
    entries.push({ key: k.key, description: k.description ?? undefined, texts });
  }

  let body: string;
  try {
    body = adapter.serialize(entries, locales);
  } catch (e) {
    if (e instanceof FormatError) throw new AppError("VALIDATION", e.message);
    throw e;
  }
  const ext = adapter.extensions[0]!;
  const suffix = opts.locale === "all" ? "all" : opts.locale;
  return { fileName: `${project.slug}.${suffix}${ext}`, contentType: adapter.contentType, body };
}

export async function exportFile(slug: string, userId: string, options: ExportOptions) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  return exportForProject(ctx.project, ctx.targetLocales, options);
}

export type StringFilter = "todo" | "untranslated" | "stale" | "review" | "approved" | "all";

export interface StringRow {
  id: string;
  key: string;
  sourceText: string;
  description: string | null;
  maxLength: number | null;
  screenshotKey: string | null;
  translation: { text: string; status: TranslationStatus; stale: boolean; updatedAt: Date } | null;
}

/** Paginated list for the editor. Uses SQL because the "stale" condition compares two columns. */
export async function listStrings(
  slug: string,
  userId: string,
  locale: string,
  opts: { filter?: StringFilter; search?: string; page?: number } = {},
): Promise<{ rows: StringRow[]; total: number; page: number; pageCount: number }> {
  const ctx = await requireAccess(slug, userId, "translate", locale);
  const filter = opts.filter ?? "todo";
  const page = Math.max(1, opts.page ?? 1);
  const search = opts.search?.trim() ? `%${opts.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;

  const conditions: Record<StringFilter, string> = {
    todo: `(t.id IS NULL OR t."sourceVersion" < k.version)`,
    untranslated: `t.id IS NULL`,
    stale: `t."sourceVersion" < k.version`,
    review: `t.status = 'NEEDS_REVIEW'`,
    approved: `t.status = 'APPROVED'`,
    all: `TRUE`,
  };
  const where = conditions[filter];
  // `where` comes from the fixed map above, never from user input.
  const base = `
    FROM "StringKey" k
    LEFT JOIN "Translation" t ON t."stringKeyId" = k.id AND t.locale = $2
    WHERE k."projectId" = $1 AND k."archivedAt" IS NULL AND ${where}
      AND ($3::text IS NULL OR k.key ILIKE $3 OR k."sourceText" ILIKE $3 OR t.text ILIKE $3)`;
  const [{ count }] = await db.$queryRawUnsafe<[{ count: bigint }]>(`SELECT COUNT(*) AS count ${base}`, ctx.project.id, locale, search);
  const rows = await db.$queryRawUnsafe<
    Array<{
      id: string;
      key: string;
      sourceText: string;
      description: string | null;
      maxLength: number | null;
      screenshotKey: string | null;
      t_text: string | null;
      t_status: TranslationStatus | null;
      stale: boolean | null;
      t_updated: Date | null;
    }>
  >(
    `SELECT k.id, k.key, k."sourceText", k.description, k."maxLength", k."screenshotKey",
            t.text AS t_text, t.status AS t_status, (t."sourceVersion" < k.version) AS stale, t."updatedAt" AS t_updated
     ${base}
     ORDER BY (t."sourceVersion" < k.version) DESC NULLS LAST, k.position ASC, k.key ASC
     LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    ctx.project.id,
    locale,
    search,
  );
  const total = Number(count);
  return {
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.map((r) => ({
      id: r.id,
      key: r.key,
      sourceText: r.sourceText,
      description: r.description,
      maxLength: r.maxLength,
      screenshotKey: r.screenshotKey,
      translation:
        r.t_text !== null && r.t_status !== null && r.t_updated !== null
          ? { text: r.t_text, status: r.t_status, stale: Boolean(r.stale), updatedAt: r.t_updated }
          : null,
    })),
  };
}

async function loadKey(projectId: string, keyId: string) {
  const key = await db.stringKey.findFirst({ where: { id: keyId, projectId, archivedAt: null } });
  if (!key) throw notFound("String");
  return key;
}

export interface SaveResult {
  saved: boolean;
  status?: TranslationStatus;
  issues: QaIssue[];
}

/** Save a translation. Blocking QA errors prevent the save and are returned to the editor. */
export async function saveTranslation(slug: string, userId: string, keyId: string, locale: string, text: string): Promise<SaveResult> {
  const ctx = await requireAccess(slug, userId, "translate", locale);
  const key = await loadKey(ctx.project.id, keyId);
  const issues = runQa({ source: key.sourceText, translation: text, maxLength: key.maxLength });
  if (hasBlockingIssue(issues)) return { saved: false, issues };

  const existing = await db.translation.findUnique({ where: { stringKeyId_locale: { stringKeyId: key.id, locale } } });
  if (existing && existing.text === text && existing.sourceVersion === key.version) {
    return { saved: true, status: existing.status, issues };
  }
  const status = statusAfterSave(ctx.membership.role, existing?.status ?? null);
  const t = await db.translation.upsert({
    where: { stringKeyId_locale: { stringKeyId: key.id, locale } },
    create: { stringKeyId: key.id, locale, text, status, sourceVersion: key.version, translatorId: userId },
    update: {
      text,
      status,
      sourceVersion: key.version,
      translatorId: userId,
      ...(status === "APPROVED" ? { reviewerId: userId } : { reviewerId: null }),
    },
  });
  await db.translationRevision.create({ data: { translationId: t.id, text, status, authorId: userId } });
  return { saved: true, status: t.status, issues };
}

/** Approve or send back a translation. Approving also clears staleness (the reviewer vouches for it). */
export async function reviewTranslation(slug: string, userId: string, keyId: string, locale: string, decision: "approve" | "reject") {
  const ctx = await requireAccess(slug, userId, "review", locale);
  const key = await loadKey(ctx.project.id, keyId);
  const existing = await db.translation.findUnique({ where: { stringKeyId_locale: { stringKeyId: key.id, locale } } });
  if (!existing) throw notFound("Translation");
  if (decision === "approve") {
    const issues = runQa({ source: key.sourceText, translation: existing.text, maxLength: key.maxLength });
    if (hasBlockingIssue(issues)) throw new AppError("VALIDATION", "Fix the blocking issues before approving", issues);
  }
  const status: TranslationStatus = decision === "approve" ? "APPROVED" : "DRAFT";
  const t = await db.translation.update({
    where: { id: existing.id },
    data: { status, reviewerId: userId, ...(decision === "approve" ? { sourceVersion: key.version } : {}) },
  });
  await db.translationRevision.create({ data: { translationId: t.id, text: t.text, status, authorId: userId } });
  return t;
}

export const keyContextSchema = z.object({
  description: z.string().trim().max(2000).nullable().optional(),
  maxLength: z.number().int().min(1).max(100_000).nullable().optional(),
});

export async function updateKeyContext(slug: string, userId: string, keyId: string, input: z.input<typeof keyContextSchema>) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  const key = await loadKey(ctx.project.id, keyId);
  const data = keyContextSchema.parse(input);
  return db.stringKey.update({
    where: { id: key.id },
    data: {
      ...(data.description !== undefined ? { description: data.description || null } : {}),
      ...(data.maxLength !== undefined ? { maxLength: data.maxLength } : {}),
    },
  });
}

export async function setScreenshot(slug: string, userId: string, keyId: string, data: Buffer) {
  const ctx = await requireAccess(slug, userId, "manageProject");
  if (!ctx.limits.screenshots) throw planLimit("Screenshots are available on paid plans");
  const key = await loadKey(ctx.project.id, keyId);
  if (data.length > MAX_SCREENSHOT_BYTES) throw new AppError("VALIDATION", "Screenshot must be 2 MB or less");
  const ext = sniffImage(data);
  if (!ext) throw new AppError("VALIDATION", "Screenshot must be a PNG, JPEG or WebP image");
  const storageKey = await localStorage.put(data, ext);
  return db.stringKey.update({ where: { id: key.id }, data: { screenshotKey: storageKey } });
}

/** Screenshots are only served to project members. */
export async function getScreenshot(slug: string, userId: string, storageKey: string) {
  const ctx = await requireAccess(slug, userId, "view");
  const owned = await db.stringKey.findFirst({ where: { projectId: ctx.project.id, screenshotKey: storageKey }, select: { id: true } });
  if (!owned) throw forbidden();
  return localStorage.get(storageKey);
}

export async function translationHistory(slug: string, userId: string, keyId: string, locale: string) {
  const ctx = await requireAccess(slug, userId, "translate", locale);
  const key = await loadKey(ctx.project.id, keyId);
  return db.translationRevision.findMany({
    where: { translation: { stringKeyId: key.id, locale } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { author: { select: { name: true } } },
  });
}
