"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import { errorMessage } from "@/server/http";
import { requireUser } from "@/server/session";
import { createAnnouncement, deleteAnnouncement, deleteExhibitor, upsertExhibitor } from "@/server/services/attendee";
import { createEventCheckout } from "@/server/services/billing";
import { createEvent, publishEvent, unpublishEvent, updateEvent } from "@/server/services/events";
import {
  createRoom,
  createSession,
  createTrack,
  deleteRoom,
  deleteSession,
  deleteSpeaker,
  deleteTrack,
  importSessionsCsv,
  setSessionFlags,
  updateSession,
  upsertSpeaker,
  type SessionInput,
} from "@/server/services/program";
import { addEditor, userOrgs } from "@/server/services/users";

/** Run a mutation, then come back to `path` with `?ok=` or `?error=`. */
async function run(path: string, fn: () => Promise<string | void>): Promise<never> {
  let ok: string | void;
  try {
    ok = await fn();
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`${path}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(path);
  redirect(ok ? `${path}?ok=${encodeURIComponent(ok)}` : path);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => (str(f, k) === "" ? null : Number(str(f, k)));

function eventInput(f: FormData) {
  return {
    name: str(f, "name"),
    tagline: str(f, "tagline"),
    description: str(f, "description"),
    timezone: str(f, "timezone"),
    startDate: str(f, "startDate"),
    endDate: str(f, "endDate"),
    venueName: str(f, "venueName"),
    venueAddress: str(f, "venueAddress"),
    accentColor: str(f, "accentColor"),
    logoUrl: str(f, "logoUrl"),
    mapImageUrl: str(f, "mapImageUrl"),
  };
}

export async function createEventAction(form: FormData) {
  const user = await requireUser();
  const [membership] = await userOrgs(user.id);
  let id: string;
  try {
    if (!membership) throw new AppError("FORBIDDEN", "You are not part of an organization");
    id = (await createEvent(membership.orgId, user.id, eventInput(form))).id;
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/dashboard?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/events/${id}`);
}

export async function updateEventAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/edit`, async () => {
    await updateEvent(eventId, user.id, eventInput(form));
    return "Saved";
  });
}

export async function publishAction(eventId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}`, async () => {
    await publishEvent(eventId, user.id);
    return "Published! Share the link or print the QR code.";
  });
}

export async function unpublishAction(eventId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}`, () => unpublishEvent(eventId, user.id).then(() => "Back to draft"));
}

export async function checkoutAction(eventId: string, form: FormData) {
  const user = await requireUser();
  let url: string;
  try {
    url = await createEventCheckout(eventId, user.id, str(form, "plan") as "COMMUNITY" | "PRO");
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/events/${eventId}?error=${encodeURIComponent(msg)}`);
  }
  redirect(url);
}

export async function addEditorAction(orgId: string, form: FormData) {
  const user = await requireUser();
  await run("/dashboard", () => addEditor(orgId, user.id, str(form, "email")).then(() => "Editor added"));
}

// ---------- Programme ----------

function sessionInput(f: FormData): SessionInput {
  return {
    title: str(f, "title"),
    description: str(f, "description"),
    date: str(f, "date"),
    startTime: str(f, "startTime"),
    endTime: str(f, "endTime"),
    roomId: str(f, "roomId"),
    trackId: str(f, "trackId"),
    speakerIds: f.getAll("speakerIds").map(String),
    tags: str(f, "tags")
      .split(/[,;]/)
      .map((t) => t.trim())
      .filter(Boolean),
    status: str(f, "status") === "CANCELLED" ? "CANCELLED" : "SCHEDULED",
    isFull: f.get("isFull") === "on",
  };
}

export async function createSessionAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => createSession(eventId, user.id, sessionInput(form)).then(() => "Session added"));
}

export async function updateSessionAction(eventId: string, sessionId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program/${sessionId}`, async () => {
    const { notificationsQueued } = await updateSession(eventId, user.id, sessionId, sessionInput(form));
    return notificationsQueued ? `Saved — ${notificationsQueued} attendees will be notified` : "Saved";
  });
}

export async function sessionFlagAction(eventId: string, sessionId: string, flag: "full" | "notFull" | "cancel" | "restore") {
  const user = await requireUser();
  const flags = { full: { isFull: true }, notFull: { isFull: false }, cancel: { status: "CANCELLED" as const }, restore: { status: "SCHEDULED" as const } }[flag];
  await run(`/events/${eventId}/program`, async () => {
    const { notificationsQueued } = await setSessionFlags(eventId, user.id, sessionId, flags);
    return notificationsQueued ? `Updated — ${notificationsQueued} attendees will be notified` : "Updated";
  });
}

export async function deleteSessionAction(eventId: string, sessionId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => deleteSession(eventId, user.id, sessionId).then(() => "Session deleted"));
}

export async function importCsvAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("VALIDATION", "Choose a CSV file");
    const r = await importSessionsCsv(eventId, user.id, await file.text(), str(form, "mode") === "replace" ? "replace" : "append");
    return `Imported ${r.imported} sessions (new: ${r.createdRooms} rooms, ${r.createdTracks} tracks, ${r.createdSpeakers} speakers)`;
  });
}

export async function createRoomAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () =>
    createRoom(eventId, user.id, { name: str(form, "name"), capacity: num(form, "capacity") }).then(() => "Room added"),
  );
}

export async function deleteRoomAction(eventId: string, roomId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => deleteRoom(eventId, user.id, roomId));
}

export async function createTrackAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => createTrack(eventId, user.id, { name: str(form, "name") }).then(() => "Track added"));
}

export async function deleteTrackAction(eventId: string, trackId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => deleteTrack(eventId, user.id, trackId));
}

export async function createSpeakerAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () =>
    upsertSpeaker(eventId, user.id, { name: str(form, "name"), bio: str(form, "bio"), photoUrl: str(form, "photoUrl") }).then(() => "Speaker added"),
  );
}

export async function deleteSpeakerAction(eventId: string, speakerId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/program`, () => deleteSpeaker(eventId, user.id, speakerId));
}

// ---------- Exhibitors & announcements ----------

export async function createExhibitorAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/exhibitors`, () =>
    upsertExhibitor(eventId, user.id, {
      name: str(form, "name"),
      booth: str(form, "booth"),
      category: str(form, "category"),
      description: str(form, "description"),
      url: str(form, "url"),
    }).then(() => "Exhibitor added"),
  );
}

export async function deleteExhibitorAction(eventId: string, exhibitorId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/exhibitors`, () => deleteExhibitor(eventId, user.id, exhibitorId));
}

export async function createAnnouncementAction(eventId: string, form: FormData) {
  const user = await requireUser();
  await run(`/events/${eventId}/announcements`, async () => {
    const { notificationsQueued } = await createAnnouncement(eventId, user.id, { title: str(form, "title"), body: str(form, "body"), push: form.get("push") === "on" });
    return form.get("push") === "on" ? `Published — notification queued for ${notificationsQueued} devices` : "Published";
  });
}

export async function deleteAnnouncementAction(eventId: string, announcementId: string) {
  const user = await requireUser();
  await run(`/events/${eventId}/announcements`, () => deleteAnnouncement(eventId, user.id, announcementId));
}
