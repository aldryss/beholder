import { deviceRegistrationSchema, PLANS, SNAPSHOT_SCHEMA_VERSION, type DeviceRegistration, type Snapshot } from "@conflux/core";
import { z } from "zod";
import { db } from "../db";
import { AppError, notFound, planLimit } from "../errors";
import { requireEventAccess } from "./access";
import { touch } from "./content";
import { enqueueForAll, MAX_ANNOUNCEMENT_PUSHES_PER_DAY } from "./push";

// ---------- Exhibitors ----------

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

export const exhibitorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  booth: text(40),
  category: text(60),
  description: text(2000),
  url: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.url({ protocol: /^https?$/ }).nullable())
    .optional(),
});

export async function upsertExhibitor(eventId: string, userId: string, input: z.input<typeof exhibitorSchema>, exhibitorId?: string) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = exhibitorSchema.parse(input);
  return db.$transaction(async (tx) => {
    let ex;
    if (exhibitorId) {
      if (!(await tx.exhibitor.findFirst({ where: { id: exhibitorId, eventId } }))) throw notFound("Exhibitor");
      ex = await tx.exhibitor.update({ where: { id: exhibitorId }, data });
    } else {
      if ((await tx.exhibitor.count({ where: { eventId } })) >= ctx.limits.maxExhibitors) {
        throw planLimit(`Your plan allows ${ctx.limits.maxExhibitors} exhibitors`);
      }
      ex = await tx.exhibitor.create({ data: { ...data, eventId } });
    }
    await touch(tx, eventId);
    return ex;
  });
}

export async function deleteExhibitor(eventId: string, userId: string, exhibitorId: string) {
  await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.exhibitor.deleteMany({ where: { id: exhibitorId, eventId } });
    if (!count) throw notFound("Exhibitor");
    await touch(tx, eventId);
  });
}

// ---------- Announcements ----------

export const announcementSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
  push: z.boolean().default(false),
});

export async function createAnnouncement(eventId: string, userId: string, input: z.input<typeof announcementSchema>) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = announcementSchema.parse(input);
  if (data.push && !ctx.limits.push) throw planLimit("Push notifications are available on paid plans");
  if (data.push && ctx.event.status !== "PUBLISHED") throw new AppError("VALIDATION", "Publish the event before sending notifications");
  if (data.push) {
    const since = new Date(Date.now() - 86_400_000);
    const recent = await db.announcement.count({ where: { eventId, pushed: true, createdAt: { gte: since } } });
    if (recent >= MAX_ANNOUNCEMENT_PUSHES_PER_DAY) {
      throw new AppError("VALIDATION", `At most ${MAX_ANNOUNCEMENT_PUSHES_PER_DAY} notified announcements per day, to keep attendees from muting the app`);
    }
  }
  return db.$transaction(async (tx) => {
    const a = await tx.announcement.create({ data: { eventId, title: data.title, body: data.body, pushed: data.push } });
    const queued = data.push ? await enqueueForAll(tx, ctx.event, data.title, data.body, { type: "announcement", announcementId: a.id }) : 0;
    await touch(tx, eventId);
    return { announcement: a, notificationsQueued: queued };
  });
}

export async function deleteAnnouncement(eventId: string, userId: string, announcementId: string) {
  await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.announcement.deleteMany({ where: { id: announcementId, eventId } });
    if (!count) throw notFound("Announcement");
    await touch(tx, eventId);
  });
}

// ---------- Public snapshot ----------

/**
 * Build the public snapshot. Drafts are only served with `preview` (organizer preview).
 * Callers cache by `contentVersion`: see the route handler.
 */
export async function buildSnapshot(slug: string, opts: { preview?: boolean } = {}): Promise<Snapshot> {
  const event = await db.event.findUnique({
    where: { slug },
    include: {
      rooms: { orderBy: [{ position: "asc" }, { name: "asc" }] },
      tracks: { orderBy: { name: "asc" } },
      speakers: { orderBy: { name: "asc" } },
      sessions: { orderBy: [{ startsAt: "asc" }, { title: "asc" }], include: { speakers: { select: { speakerId: true } } } },
      exhibitors: { orderBy: { name: "asc" } },
      announcements: { orderBy: { createdAt: "desc" }, take: 100 },
      changes: { orderBy: { createdAt: "desc" }, take: 100 },
    },
  });
  if (!event || (event.status === "DRAFT" && !opts.preview)) throw notFound("Event");
  const limits = PLANS[event.plan];
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    contentVersion: event.contentVersion,
    generatedAt: new Date().toISOString(),
    event: {
      slug: event.slug,
      name: event.name,
      tagline: event.tagline,
      description: event.description,
      timezone: event.timezone,
      startDate: event.startDate,
      endDate: event.endDate,
      venueName: event.venueName,
      venueAddress: event.venueAddress,
      accentColor: limits.branding ? event.accentColor : null,
      logoUrl: limits.branding ? event.logoUrl : null,
      mapImageUrl: event.mapImageUrl,
      pushEnabled: limits.push,
      showBadge: !limits.branding,
    },
    rooms: event.rooms.map((r) => ({ id: r.id, name: r.name, mapX: r.mapX, mapY: r.mapY })),
    tracks: event.tracks.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    speakers: event.speakers.map((s) => ({ id: s.id, name: s.name, bio: s.bio, photoUrl: s.photoUrl })),
    sessions: event.sessions.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      roomId: s.roomId,
      trackId: s.trackId,
      speakerIds: s.speakers.map((x) => x.speakerId),
      tags: s.tags,
      status: s.status,
      isFull: s.isFull,
    })),
    exhibitors: event.exhibitors.map((e) => ({ id: e.id, name: e.name, booth: e.booth, category: e.category, description: e.description, url: e.url })),
    announcements: event.announcements.map((a) => ({ id: a.id, title: a.title, body: a.body, createdAt: a.createdAt.toISOString() })),
    changes: event.changes.map((c) => ({ id: c.id, sessionId: c.sessionId, message: c.message, createdAt: c.createdAt.toISOString() })),
  };
}

/** Cheap lookup used for ETag/304 before building the full snapshot. */
export async function publicVersion(slug: string) {
  const e = await db.event.findUnique({ where: { slug }, select: { status: true, contentVersion: true } });
  if (!e || e.status === "DRAFT") return null;
  return e.contentVersion;
}

// ---------- Devices ----------

/**
 * Anonymous device registration (idempotent). A device belongs to one event; the same UUID
 * cannot be moved to another event.
 */
export async function registerDevice(slug: string, input: DeviceRegistration | unknown) {
  const data = deviceRegistrationSchema.parse(input);
  const event = await db.event.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!event || event.status === "DRAFT") throw notFound("Event");
  const existing = await db.device.findUnique({ where: { id: data.deviceId }, select: { eventId: true } });
  if (existing && existing.eventId !== event.id) throw new AppError("CONFLICT", "Device id already used for another event");
  const sessionIds = new Set((await db.session.findMany({ where: { eventId: event.id }, select: { id: true } })).map((s) => s.id));
  const favorites = [...new Set(data.favoriteSessionIds)].filter((id) => sessionIds.has(id));
  const fields = {
    platform: data.platform,
    pushToken: data.pushToken,
    // A fresh token re-enables a device that Apple/Google had rejected.
    ...(data.pushToken ? { pushDisabledAt: null } : {}),
    favoriteSessionIds: favorites,
    lastSeenAt: new Date(),
  };
  await db.device.upsert({ where: { id: data.deviceId }, create: { id: data.deviceId, eventId: event.id, ...fields }, update: fields });
  return { favorites: favorites.length };
}

/** GDPR: an attendee can erase their device record from the app settings. */
export async function deleteDevice(slug: string, deviceId: string) {
  const event = await db.event.findUnique({ where: { slug }, select: { id: true } });
  if (!event) throw notFound("Event");
  await db.device.deleteMany({ where: { id: deviceId, eventId: event.id } });
}

// ---------- Analytics ----------

export async function analytics(eventId: string, userId: string) {
  const ctx = await requireEventAccess(eventId, userId, "read");
  if (!ctx.limits.analytics) throw planLimit("Analytics are available on paid plans");
  const favoriteCounts = await db.$queryRaw<Array<{ session_id: string; favorites: bigint }>>`
    SELECT fav AS session_id, COUNT(*) AS favorites
    FROM "Device", unnest("favoriteSessionIds") AS fav
    WHERE "eventId" = ${eventId}
    GROUP BY fav`;
  const counts = new Map(favoriteCounts.map((r) => [r.session_id, Number(r.favorites)]));
  const sessions = await db.session.findMany({
    where: { eventId },
    include: { room: { select: { name: true, capacity: true } }, track: { select: { name: true } } },
    orderBy: { startsAt: "asc" },
  });
  const devices = await db.device.groupBy({ by: ["platform"], where: { eventId }, _count: true });
  const rows = sessions
    .map((s) => ({
      id: s.id,
      title: s.title,
      startsAt: s.startsAt,
      room: s.room?.name ?? null,
      capacity: s.room?.capacity ?? null,
      track: s.track?.name ?? null,
      favorites: counts.get(s.id) ?? 0,
    }))
    .sort((a, b) => b.favorites - a.favorites);
  const byTrack = new Map<string, number>();
  for (const r of rows) byTrack.set(r.track ?? "—", (byTrack.get(r.track ?? "—") ?? 0) + r.favorites);
  return {
    devices: Object.fromEntries(devices.map((d) => [d.platform, d._count])) as Partial<Record<"ios" | "android" | "web", number>>,
    sessions: rows,
    byTrack: [...byTrack.entries()].map(([track, favorites]) => ({ track, favorites })).sort((a, b) => b.favorites - a.favorites),
  };
}
