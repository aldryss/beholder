import { addDays, diffSession, localDate, parseSessionsCsv, zonedToUtc, type SessionState } from "@conflux/core";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../db";
import { AppError, notFound, planLimit } from "../errors";
import { requireEventAccess, type EventContext } from "./access";
import { touch } from "./content";
import { enqueueForFavorites } from "./push";

const TRACK_COLORS = ["#5b3fd6", "#d6453f", "#1f8a5b", "#d68a1f", "#1f6fd6", "#b03fd6", "#3fa9d6", "#8a6d1f"];

const name = z.string().trim().min(1).max(120);

// ---------- Rooms ----------

export const roomSchema = z.object({
  name,
  capacity: z.number().int().positive().max(100_000).nullable().optional(),
  mapX: z.number().min(0).max(1).nullable().optional(),
  mapY: z.number().min(0).max(1).nullable().optional(),
});

async function checkRoomLimit(ctx: EventContext, adding: number) {
  const count = await db.room.count({ where: { eventId: ctx.event.id } });
  if (count + adding > ctx.limits.maxRooms) throw planLimit(`Your plan allows ${ctx.limits.maxRooms} rooms`);
}

export async function createRoom(eventId: string, userId: string, input: z.input<typeof roomSchema>) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = roomSchema.parse(input);
  await checkRoomLimit(ctx, 1);
  return db.$transaction(async (tx) => {
    const position = await tx.room.count({ where: { eventId } });
    const room = await tx.room.create({ data: { ...data, eventId, position } }).catch(uniqueToConflict("A room with this name already exists"));
    await touch(tx, eventId);
    return room;
  });
}

export async function updateRoom(eventId: string, userId: string, roomId: string, input: z.input<typeof roomSchema>) {
  await requireEventAccess(eventId, userId);
  const data = roomSchema.parse(input);
  const before = await db.room.findFirst({ where: { id: roomId, eventId } });
  if (!before) throw notFound("Room");
  return db.$transaction(async (tx) => {
    const room = await tx.room.update({ where: { id: roomId }, data }).catch(uniqueToConflict("A room with this name already exists"));
    await touch(tx, eventId);
    return room;
  });
}

export async function deleteRoom(eventId: string, userId: string, roomId: string) {
  await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.room.deleteMany({ where: { id: roomId, eventId } });
    if (!count) throw notFound("Room");
    await touch(tx, eventId);
  });
}

// ---------- Tracks ----------

export const trackSchema = z.object({
  name,
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export async function createTrack(eventId: string, userId: string, input: z.input<typeof trackSchema>) {
  await requireEventAccess(eventId, userId);
  const data = trackSchema.parse(input);
  return db.$transaction(async (tx) => {
    const count = await tx.track.count({ where: { eventId } });
    const track = await tx.track
      .create({ data: { eventId, name: data.name, color: data.color ?? TRACK_COLORS[count % TRACK_COLORS.length]! } })
      .catch(uniqueToConflict("A track with this name already exists"));
    await touch(tx, eventId);
    return track;
  });
}

export async function deleteTrack(eventId: string, userId: string, trackId: string) {
  await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.track.deleteMany({ where: { id: trackId, eventId } });
    if (!count) throw notFound("Track");
    await touch(tx, eventId);
  });
}

// ---------- Speakers ----------

export const speakerSchema = z.object({
  name,
  bio: z
    .string()
    .trim()
    .max(3000)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  photoUrl: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.url({ protocol: /^https?$/ }).nullable())
    .optional(),
});

export async function upsertSpeaker(eventId: string, userId: string, input: z.input<typeof speakerSchema>, speakerId?: string) {
  await requireEventAccess(eventId, userId);
  const data = speakerSchema.parse(input);
  return db.$transaction(async (tx) => {
    let speaker;
    if (speakerId) {
      if (!(await tx.speaker.findFirst({ where: { id: speakerId, eventId } }))) throw notFound("Speaker");
      speaker = await tx.speaker.update({ where: { id: speakerId }, data }).catch(uniqueToConflict("A speaker with this name already exists"));
    } else {
      speaker = await tx.speaker.create({ data: { ...data, eventId } }).catch(uniqueToConflict("A speaker with this name already exists"));
    }
    await touch(tx, eventId);
    return speaker;
  });
}

export async function deleteSpeaker(eventId: string, userId: string, speakerId: string) {
  await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    const { count } = await tx.speaker.deleteMany({ where: { id: speakerId, eventId } });
    if (!count) throw notFound("Speaker");
    await touch(tx, eventId);
  });
}

// ---------- Sessions ----------

const localTime = z.string().regex(/^\d{2}:\d{2}$/, "Use the HH:mm format");

/** Times are entered in the event's local time zone. */
export const sessionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z
    .string()
    .trim()
    .max(5000)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: localTime,
  endTime: localTime,
  roomId: z
    .string()
    .transform((v) => v || null)
    .nullable()
    .optional(),
  trackId: z
    .string()
    .transform((v) => v || null)
    .nullable()
    .optional(),
  speakerIds: z.array(z.string()).max(30).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  status: z.enum(["SCHEDULED", "CANCELLED"]).default("SCHEDULED"),
  isFull: z.boolean().default(false),
});
export type SessionInput = z.input<typeof sessionSchema>;

function resolveTimes(ctx: EventContext, data: z.output<typeof sessionSchema>) {
  const { event } = ctx;
  let startsAt: Date;
  let endsAt: Date;
  try {
    startsAt = zonedToUtc(data.date, data.startTime, event.timezone);
    endsAt = zonedToUtc(data.date, data.endTime, event.timezone);
  } catch (e) {
    throw new AppError("VALIDATION", (e as Error).message);
  }
  // An end time earlier than the start time means the session runs past midnight.
  if (endsAt < startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000);
  validateWindow(ctx, startsAt, endsAt);
  return { startsAt, endsAt };
}

function validateWindow(ctx: EventContext, startsAt: Date, endsAt: Date) {
  if (endsAt <= startsAt) throw new AppError("VALIDATION", "End must be after start");
  if (endsAt.getTime() - startsAt.getTime() > 86_400_000) throw new AppError("VALIDATION", "A session cannot last more than 24 hours");
  const day = localDate(startsAt, ctx.event.timezone);
  // One day of tolerance on each side for eve parties and late-night events.
  if (day < addDays(ctx.event.startDate, -1) || day > addDays(ctx.event.endDate, 1)) {
    throw new AppError("VALIDATION", `Session date ${day} is outside the event dates (${ctx.event.startDate} → ${ctx.event.endDate})`);
  }
}

async function checkRefs(tx: Prisma.TransactionClient, eventId: string, data: { roomId?: string | null; trackId?: string | null; speakerIds: string[] }) {
  if (data.roomId && !(await tx.room.findFirst({ where: { id: data.roomId, eventId } }))) throw notFound("Room");
  if (data.trackId && !(await tx.track.findFirst({ where: { id: data.trackId, eventId } }))) throw notFound("Track");
  if (data.speakerIds.length) {
    const n = await tx.speaker.count({ where: { id: { in: data.speakerIds }, eventId } });
    if (n !== new Set(data.speakerIds).size) throw notFound("Speaker");
  }
}

async function sessionState(tx: Prisma.TransactionClient, sessionId: string): Promise<SessionState> {
  const s = await tx.session.findUniqueOrThrow({ where: { id: sessionId }, include: { room: { select: { name: true } } } });
  return { title: s.title, startsAt: s.startsAt, endsAt: s.endsAt, roomName: s.room?.name ?? null, status: s.status };
}

/**
 * Record an attendee-visible change on a published event: changes feed + push to favorites.
 * Returns the number of queued notifications.
 */
async function recordChange(tx: Prisma.TransactionClient, ctx: EventContext, sessionId: string, before: SessionState, after: SessionState) {
  if (ctx.event.status !== "PUBLISHED") return 0;
  const change = diffSession(before, after, ctx.event.timezone);
  if (!change) return 0;
  await tx.sessionChange.create({ data: { eventId: ctx.event.id, sessionId, message: change.message } });
  if (!ctx.limits.push) return 0;
  return enqueueForFavorites(tx, ctx.event, sessionId, ctx.event.name, change.message);
}

export async function createSession(eventId: string, userId: string, input: SessionInput) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = sessionSchema.parse(input);
  const { startsAt, endsAt } = resolveTimes(ctx, data);
  const count = await db.session.count({ where: { eventId } });
  if (count + 1 > ctx.limits.maxSessions) throw planLimit(`Your plan allows ${ctx.limits.maxSessions} sessions`);
  return db.$transaction(async (tx) => {
    await checkRefs(tx, eventId, data);
    const s = await tx.session.create({
      data: {
        eventId,
        title: data.title,
        description: data.description ?? null,
        startsAt,
        endsAt,
        roomId: data.roomId ?? null,
        trackId: data.trackId ?? null,
        tags: data.tags,
        status: data.status,
        isFull: data.isFull,
        speakers: { create: [...new Set(data.speakerIds)].map((speakerId) => ({ speakerId })) },
      },
    });
    await touch(tx, eventId);
    return s;
  });
}

export async function updateSession(eventId: string, userId: string, sessionId: string, input: SessionInput) {
  const ctx = await requireEventAccess(eventId, userId);
  const data = sessionSchema.parse(input);
  const { startsAt, endsAt } = resolveTimes(ctx, data);
  return db.$transaction(async (tx) => {
    if (!(await tx.session.findFirst({ where: { id: sessionId, eventId } }))) throw notFound("Session");
    await checkRefs(tx, eventId, data);
    const before = await sessionState(tx, sessionId);
    await tx.sessionSpeaker.deleteMany({ where: { sessionId } });
    const s = await tx.session.update({
      where: { id: sessionId },
      data: {
        title: data.title,
        description: data.description ?? null,
        startsAt,
        endsAt,
        roomId: data.roomId ?? null,
        trackId: data.trackId ?? null,
        tags: data.tags,
        status: data.status,
        isFull: data.isFull,
        speakers: { create: [...new Set(data.speakerIds)].map((speakerId) => ({ speakerId })) },
      },
    });
    const queued = await recordChange(tx, ctx, sessionId, before, await sessionState(tx, sessionId));
    await touch(tx, eventId);
    return { session: s, notificationsQueued: queued };
  });
}

/** Quick day-of actions from a phone: mark full, cancel, restore. */
export async function setSessionFlags(eventId: string, userId: string, sessionId: string, flags: { isFull?: boolean; status?: "SCHEDULED" | "CANCELLED" }) {
  const ctx = await requireEventAccess(eventId, userId);
  return db.$transaction(async (tx) => {
    if (!(await tx.session.findFirst({ where: { id: sessionId, eventId } }))) throw notFound("Session");
    const before = await sessionState(tx, sessionId);
    const s = await tx.session.update({ where: { id: sessionId }, data: flags });
    const queued = await recordChange(tx, ctx, sessionId, before, await sessionState(tx, sessionId));
    await touch(tx, eventId);
    return { session: s, notificationsQueued: queued };
  });
}

/** Deleting a published session is treated as a cancellation for attendees who favorited it. */
export async function deleteSession(eventId: string, userId: string, sessionId: string) {
  const ctx = await requireEventAccess(eventId, userId);
  await db.$transaction(async (tx) => {
    if (!(await tx.session.findFirst({ where: { id: sessionId, eventId } }))) throw notFound("Session");
    const before = await sessionState(tx, sessionId);
    if (before.status !== "CANCELLED") await recordChange(tx, ctx, sessionId, before, { ...before, status: "CANCELLED" });
    await tx.session.delete({ where: { id: sessionId } });
    await touch(tx, eventId);
  });
}

export async function listSessions(eventId: string, userId: string) {
  await requireEventAccess(eventId, userId, "read");
  return db.session.findMany({
    where: { eventId },
    orderBy: [{ startsAt: "asc" }, { title: "asc" }],
    include: { room: true, track: true, speakers: { include: { speaker: true } } },
  });
}

// ---------- CSV import ----------

export interface CsvImportReport {
  imported: number;
  createdRooms: number;
  createdTracks: number;
  createdSpeakers: number;
}

/**
 * Atomic programme import. Rooms, tracks and speakers are matched by name (case-insensitive)
 * and created when missing. `replace` deletes existing sessions first (only allowed on drafts,
 * so attendees never see the programme vanish).
 */
export async function importSessionsCsv(eventId: string, userId: string, content: string, mode: "append" | "replace"): Promise<CsvImportReport> {
  const ctx = await requireEventAccess(eventId, userId);
  if (mode === "replace" && ctx.event.status === "PUBLISHED") {
    throw new AppError("VALIDATION", "Replacing the whole programme is only possible while the event is a draft; use append or unpublish first");
  }
  if (content.length > 5_000_000) throw new AppError("VALIDATION", "File is larger than 5 MB");
  const parsed = parseSessionsCsv(content, ctx.event.timezone);
  if (parsed.errors.length) {
    const list = parsed.errors.slice(0, 10).map((e) => `line ${e.line}: ${e.message}`).join("; ");
    const more = parsed.errors.length > 10 ? ` (+${parsed.errors.length - 10} more)` : "";
    throw new AppError("VALIDATION", `Nothing was imported. Fix these lines: ${list}${more}`, parsed.errors);
  }
  if (!parsed.sessions.length) throw new AppError("VALIDATION", "The file has no sessions");
  for (const s of parsed.sessions) {
    try {
      validateWindow(ctx, s.startsAt, s.endsAt);
    } catch (e) {
      throw new AppError("VALIDATION", `Nothing was imported. Line ${s.line}: ${(e as Error).message}`);
    }
  }

  const existing = mode === "replace" ? 0 : await db.session.count({ where: { eventId } });
  if (existing + parsed.sessions.length > ctx.limits.maxSessions) {
    throw planLimit(`This import would bring the event to ${existing + parsed.sessions.length} sessions; your plan allows ${ctx.limits.maxSessions}`);
  }

  return db.$transaction(
    async (tx) => {
      if (mode === "replace") await tx.session.deleteMany({ where: { eventId } });
      const key = (s: string) => s.trim().toLowerCase();
      const report: CsvImportReport = { imported: 0, createdRooms: 0, createdTracks: 0, createdSpeakers: 0 };

      const rooms = new Map((await tx.room.findMany({ where: { eventId } })).map((r) => [key(r.name), r.id]));
      const roomNames = [...new Set(parsed.sessions.map((s) => s.room).filter((r): r is string => !!r))];
      const newRooms = roomNames.filter((r) => !rooms.has(key(r)));
      if (rooms.size + newRooms.length > ctx.limits.maxRooms) throw planLimit(`This import needs ${rooms.size + newRooms.length} rooms; your plan allows ${ctx.limits.maxRooms}`);
      for (const r of newRooms) {
        rooms.set(key(r), (await tx.room.create({ data: { eventId, name: r, position: rooms.size } })).id);
        report.createdRooms++;
      }

      const tracks = new Map((await tx.track.findMany({ where: { eventId } })).map((t) => [key(t.name), t.id]));
      for (const t of new Set(parsed.sessions.map((s) => s.track).filter((x): x is string => !!x))) {
        if (tracks.has(key(t))) continue;
        tracks.set(key(t), (await tx.track.create({ data: { eventId, name: t, color: TRACK_COLORS[tracks.size % TRACK_COLORS.length]! } })).id);
        report.createdTracks++;
      }

      const speakers = new Map((await tx.speaker.findMany({ where: { eventId } })).map((s) => [key(s.name), s.id]));
      for (const sp of new Set(parsed.sessions.flatMap((s) => s.speakers))) {
        if (speakers.has(key(sp))) continue;
        speakers.set(key(sp), (await tx.speaker.create({ data: { eventId, name: sp } })).id);
        report.createdSpeakers++;
      }

      for (const s of parsed.sessions) {
        await tx.session.create({
          data: {
            eventId,
            title: s.title,
            description: s.description,
            startsAt: s.startsAt,
            endsAt: s.endsAt,
            roomId: s.room ? rooms.get(key(s.room))! : null,
            trackId: s.track ? tracks.get(key(s.track))! : null,
            tags: s.tags,
            speakers: { create: [...new Set(s.speakers.map((sp) => speakers.get(key(sp))!))].map((speakerId) => ({ speakerId })) },
          },
        });
        report.imported++;
      }
      await touch(tx, eventId);
      return report;
    },
    { timeout: 60_000 },
  );
}

function uniqueToConflict(message: string) {
  return (e: unknown): never => {
    if ((e as { code?: string }).code === "P2002") throw new AppError("CONFLICT", message);
    throw e;
  };
}
