import { addDays, detectConflicts, isValidTimeZone, publishBlockers, recommendedPlan, type Conflict } from "@conflux/core";
import { z } from "zod";
import { db } from "../db";
import { AppError } from "../errors";
import { requireEventAccess, requireOrgMember } from "./access";
import { touch } from "./content";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();
const httpsUrl = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(z.url({ protocol: /^https?$/ }).nullable())
  .optional();

export const eventSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    tagline: optionalText(160),
    description: optionalText(5000),
    timezone: z.string().refine(isValidTimeZone, "Unknown time zone (use e.g. Europe/Paris)"),
    startDate: isoDate,
    endDate: isoDate,
    venueName: optionalText(120),
    venueAddress: optionalText(300),
    accentColor: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #5b3fd6").nullable())
      .optional(),
    logoUrl: httpsUrl,
    mapImageUrl: httpsUrl,
  })
  .refine((e) => e.endDate >= e.startDate, { message: "End date must be on or after the start date", path: ["endDate"] })
  .refine((e) => e.endDate <= addDays(e.startDate, 13), { message: "Events can last up to 14 days", path: ["endDate"] });

export type EventInput = z.input<typeof eventSchema>;

function slugify(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "event"
  );
}

async function uniqueSlug(base: string) {
  for (let i = 0; i < 100; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    if (!(await db.event.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw new AppError("CONFLICT", "Could not allocate an event URL");
}

export async function createEvent(orgId: string, userId: string, input: EventInput) {
  await requireOrgMember(orgId, userId);
  const data = eventSchema.parse(input);
  return db.event.create({ data: { ...data, orgId, slug: await uniqueSlug(slugify(data.name)) } });
}

export async function updateEvent(eventId: string, userId: string, input: EventInput) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = eventSchema.parse(input);
  if (!ctx.limits.branding && (data.accentColor || data.logoUrl)) {
    throw new AppError("PLAN_LIMIT", "Custom colors and logo are available on paid plans. Upgrade your plan to continue.");
  }
  return db.$transaction(async (tx) => {
    const e = await tx.event.update({ where: { id: eventId }, data });
    await touch(tx, eventId);
    return e;
  });
}

export async function listEvents(orgId: string, userId: string) {
  await requireOrgMember(orgId, userId);
  return db.event.findMany({
    where: { orgId },
    orderBy: { startDate: "desc" },
    include: { _count: { select: { sessions: true, devices: true } } },
  });
}

export async function eventCounts(eventId: string) {
  const [sessions, rooms, exhibitors] = await Promise.all([
    db.session.count({ where: { eventId } }),
    db.room.count({ where: { eventId } }),
    db.exhibitor.count({ where: { eventId } }),
  ]);
  return { sessions, rooms, exhibitors };
}

export async function eventOverview(eventId: string, userId: string) {
  const ctx = await requireEventAccess(eventId, userId, "read");
  const counts = await eventCounts(eventId);
  const sessions = await db.session.findMany({
    where: { eventId },
    select: { id: true, title: true, startsAt: true, endsAt: true, roomId: true, status: true, speakers: { select: { speakerId: true } } },
  });
  const conflicts: Conflict[] = detectConflicts(sessions.map((s) => ({ ...s, speakerIds: s.speakers.map((x) => x.speakerId) })));
  return {
    ...ctx,
    counts,
    conflicts,
    blockers: publishBlockers(ctx.event.plan, counts),
    recommendedPlan: recommendedPlan(counts),
    devices: await db.device.count({ where: { eventId } }),
  };
}

export async function publishEvent(eventId: string, userId: string) {
  const ctx = await requireEventAccess(eventId, userId);
  const blockers = publishBlockers(ctx.event.plan, await eventCounts(eventId));
  if (blockers.length) throw new AppError("PLAN_LIMIT", `Cannot publish: ${blockers.join("; ")}. Upgrade your plan to continue.`);
  return db.$transaction(async (tx) => {
    const e = await tx.event.update({
      where: { id: eventId },
      data: { status: "PUBLISHED", publishedAt: ctx.event.publishedAt ?? new Date() },
    });
    await touch(tx, eventId);
    return e;
  });
}

export async function unpublishEvent(eventId: string, userId: string) {
  await requireEventAccess(eventId, userId);
  return db.$transaction(async (tx) => {
    const e = await tx.event.update({ where: { id: eventId }, data: { status: "DRAFT" } });
    await touch(tx, eventId);
    return e;
  });
}

/** Archive events 30 days after they end. Called by the daily cron. */
export async function archiveFinishedEvents(today = new Date().toISOString().slice(0, 10)) {
  const { count } = await db.event.updateMany({
    where: { status: { not: "ARCHIVED" }, endDate: { lt: addDays(today, -30) } },
    data: { status: "ARCHIVED" },
  });
  return count;
}
