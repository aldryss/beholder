import { snapshotSchema } from "@conflux/core";
import type Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createAnnouncement, analytics, buildSnapshot, deleteDevice, publicVersion, registerDevice, upsertExhibitor } from "@/server/services/attendee";
import { handleStripeEvent } from "@/server/services/billing";
import { archiveFinishedEvents, eventOverview, publishEvent, updateEvent } from "@/server/services/events";
import {
  createRoom,
  createSession,
  createTrack,
  deleteSession,
  importSessionsCsv,
  setSessionFlags,
  updateSession,
  upsertSpeaker,
} from "@/server/services/program";
import { processOutbox, type PushSender } from "@/server/services/push";
import { makeEvent, makeOrganizer, resetDb, setPlan, uuid } from "./helpers";

beforeEach(resetDb);

const CSV = [
  "Titre;Jour;Début;Fin;Salle;Thématique;Intervenants",
  "Ouverture;13/03/2027;10h;10h30;Grande scène;Général;",
  "Doublage VF : Q&A;13/03/2027;14h;15h;Salle A;Doublage;Alice",
  "Atelier dessin;13/03/2027;14h;16h;Salle B;Ateliers;Bob",
  "Concours cosplay;14/03/2027;15h;17h;Grande scène;Cosplay;Alice",
].join("\n");

describe("organizer setup", () => {
  it("imports a programme spreadsheet, creating rooms, tracks and speakers", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    const r = await importSessionsCsv(ev.id, user.id, CSV, "append");
    expect(r).toEqual({ imported: 4, createdRooms: 3, createdTracks: 4, createdSpeakers: 2 });
    const s = await db.session.findFirstOrThrow({ where: { title: "Doublage VF : Q&A" }, include: { room: true } });
    expect(s.startsAt.toISOString()).toBe("2027-03-13T13:00:00.000Z");
    expect(s.room?.name).toBe("Salle A");
  });

  it("rejects the whole file when a line is invalid or outside the event dates", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    await expect(importSessionsCsv(ev.id, user.id, CSV + "\nCassé;13/03/2027;25h;26h;;;", "append")).rejects.toMatchObject({
      code: "VALIDATION",
      message: expect.stringContaining("line 6"),
    });
    await expect(importSessionsCsv(ev.id, user.id, "title,start,end\nLate,2027-04-01 10:00,2027-04-01 11:00", "append")).rejects.toMatchObject({
      message: expect.stringMatching(/outside the event dates/),
    });
    expect(await db.session.count()).toBe(0);
  });

  it("detects room and speaker conflicts", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    await importSessionsCsv(ev.id, user.id, CSV + "\nSignatures Alice;13/03/2027;14h30;15h30;Salle B;;Alice", "append");
    const o = await eventOverview(ev.id, user.id);
    expect(o.conflicts.map((c) => c.kind).sort()).toEqual(["room", "speaker"]);
    expect(o.counts).toEqual({ sessions: 5, rooms: 3, exhibitors: 0 });
  });

  it("enforces plan limits on publish, rooms, branding and push", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    const many = ["title,start,end", ...Array.from({ length: 41 }, (_, i) => `S${i},2027-03-13 10:00,2027-03-13 11:00`)].join("\n");
    await importSessionsCsv(ev.id, user.id, many.split("\n").slice(0, 41).join("\n"), "append");
    await expect(createSession(ev.id, user.id, { title: "One more", date: "2027-03-13", startTime: "12:00", endTime: "13:00" })).rejects.toMatchObject({
      code: "PLAN_LIMIT",
    });
    for (const n of ["A", "B", "C"]) await createRoom(ev.id, user.id, { name: n });
    await expect(createRoom(ev.id, user.id, { name: "D" })).rejects.toMatchObject({ code: "PLAN_LIMIT" });
    await expect(
      updateEvent(ev.id, user.id, { name: ev.name, timezone: ev.timezone, startDate: ev.startDate, endDate: ev.endDate, accentColor: "#ff0000" }),
    ).rejects.toMatchObject({ code: "PLAN_LIMIT" });
    await publishEvent(ev.id, user.id);
    await expect(createAnnouncement(ev.id, user.id, { title: "Hi", body: "x", push: true })).rejects.toMatchObject({ code: "PLAN_LIMIT" });
  });

  it("validates event fields", async () => {
    const { user, orgId } = await makeOrganizer();
    await expect(makeEvent(orgId, user.id, { timezone: "Mars/Olympus" })).rejects.toThrow(/time zone/);
    await expect(makeEvent(orgId, user.id, { startDate: "2027-03-14", endDate: "2027-03-13" })).rejects.toThrow(/End date/);
    const a = await makeEvent(orgId, user.id);
    const b = await makeEvent(orgId, user.id);
    expect([a.slug, b.slug]).toEqual(["mangafest-2027", "mangafest-2027-2"]);
  });

  it("hides events from other organizations", async () => {
    const camille = await makeOrganizer("camille");
    const eve = await makeOrganizer("eve");
    const ev = await makeEvent(camille.orgId, camille.user.id);
    await expect(createRoom(ev.id, eve.user.id, { name: "X" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(makeEvent(camille.orgId, eve.user.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("day-of changes and notifications", () => {
  async function publishedEvent() {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    await setPlan(ev.id, "COMMUNITY");
    await importSessionsCsv(ev.id, user.id, CSV, "append");
    await publishEvent(ev.id, user.id);
    const sessions = await db.session.findMany({ where: { eventId: ev.id }, include: { speakers: true } });
    const byTitle = (t: string) => sessions.find((s) => s.title === t)!;
    return { user, ev, byTitle };
  }

  it("notifies only devices that favorited a moved session, through the outbox", async () => {
    const { user, ev, byTitle } = await publishedEvent();
    const qa = byTitle("Doublage VF : Q&A");
    const hugo = uuid();
    const other = uuid();
    await registerDevice(ev.slug, { deviceId: hugo, platform: "ios", pushToken: "ExponentPushToken[hugo]", favoriteSessionIds: [qa.id, "ghost"] });
    await registerDevice(ev.slug, { deviceId: other, platform: "android", pushToken: "ExponentPushToken[other]", favoriteSessionIds: [] });
    expect((await db.device.findUniqueOrThrow({ where: { id: hugo } })).favoriteSessionIds).toEqual([qa.id]);

    const roomC = await createRoom(ev.id, user.id, { name: "Salle C" });
    const res = await updateSession(ev.id, user.id, qa.id, {
      title: qa.title,
      date: "2027-03-13",
      startTime: "14:00",
      endTime: "15:00",
      roomId: roomC.id,
      trackId: qa.trackId,
      speakerIds: qa.speakers.map((s) => s.speakerId),
    });
    expect(res.notificationsQueued).toBe(1);

    const sent: string[] = [];
    const sender: PushSender = async (msgs) => msgs.map((m) => (sent.push(`${m.to}|${m.body}`), { status: "ok" as const }));
    expect(await processOutbox(sender)).toMatchObject({ sent: 1, failed: 0 });
    expect(sent).toEqual(["ExponentPushToken[hugo]|Doublage VF : Q&A — moved to Salle C, 14:00"]);
    expect((await db.pushMessage.findFirstOrThrow()).data).toEqual({ type: "session", slug: ev.slug, sessionId: qa.id });
    expect(await processOutbox(sender)).toMatchObject({ sent: 0 });

    const snap = snapshotSchema.parse(await buildSnapshot(ev.slug));
    expect(snap.changes[0]!.message).toBe("Doublage VF : Q&A — moved to Salle C, 14:00");
  });

  it("does not notify for edits attendees do not care about, nor on drafts", async () => {
    const { user, ev, byTitle } = await publishedEvent();
    const s = byTitle("Atelier dessin");
    await registerDevice(ev.slug, { deviceId: uuid(), platform: "ios", pushToken: "ExponentPushToken[x]", favoriteSessionIds: [s.id] });
    const res = await updateSession(ev.id, user.id, s.id, {
      title: s.title,
      description: "Bring pencils",
      date: "2027-03-13",
      startTime: "14:00",
      endTime: "16:00",
      roomId: s.roomId,
      trackId: s.trackId,
      speakerIds: s.speakers.map((x) => x.speakerId),
    });
    expect(res.notificationsQueued).toBe(0);
    expect(await db.sessionChange.count()).toBe(0);
  });

  it("treats cancel and delete as cancellations, and marks sessions full silently", async () => {
    const { user, ev, byTitle } = await publishedEvent();
    const a = byTitle("Atelier dessin");
    const b = byTitle("Concours cosplay");
    await registerDevice(ev.slug, { deviceId: uuid(), platform: "ios", pushToken: "ExponentPushToken[x]", favoriteSessionIds: [a.id, b.id] });
    expect((await setSessionFlags(ev.id, user.id, a.id, { isFull: true })).notificationsQueued).toBe(0);
    expect((await setSessionFlags(ev.id, user.id, a.id, { status: "CANCELLED" })).notificationsQueued).toBe(1);
    await deleteSession(ev.id, user.id, b.id);
    const messages = (await db.sessionChange.findMany({ orderBy: { createdAt: "asc" } })).map((c) => c.message);
    expect(messages).toEqual(["Atelier dessin — cancelled", "Concours cosplay — cancelled"]);
    expect(await db.pushMessage.count()).toBe(2);
  });

  it("retries on provider outage and disables unregistered devices", async () => {
    const { user, ev } = await publishedEvent();
    const d = uuid();
    await registerDevice(ev.slug, { deviceId: d, platform: "android", pushToken: "ExponentPushToken[gone]" });
    await createAnnouncement(ev.id, user.id, { title: "Signing moved", body: "Now at 15:00", push: true });

    const down: PushSender = async () => {
      throw new Error("503");
    };
    expect(await processOutbox(down)).toMatchObject({ retried: 1 });
    expect((await db.pushMessage.findFirstOrThrow()).status).toBe("PENDING");

    const gone: PushSender = async (m) => m.map(() => ({ status: "error" as const, error: "DeviceNotRegistered" }));
    expect(await processOutbox(gone)).toMatchObject({ failed: 1, disabledDevices: 1 });
    expect((await db.device.findUniqueOrThrow({ where: { id: d } })).pushDisabledAt).not.toBeNull();

    // A new token from the app re-enables the device.
    await registerDevice(ev.slug, { deviceId: d, platform: "android", pushToken: "ExponentPushToken[new]" });
    expect((await db.device.findUniqueOrThrow({ where: { id: d } })).pushDisabledAt).toBeNull();
  });

  it("limits notified announcements per day", async () => {
    const { user, ev } = await publishedEvent();
    for (let i = 0; i < 10; i++) await createAnnouncement(ev.id, user.id, { title: `A${i}`, body: "x", push: true });
    await expect(createAnnouncement(ev.id, user.id, { title: "Spam", body: "x", push: true })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(createAnnouncement(ev.id, user.id, { title: "Quiet", body: "x", push: false })).resolves.toBeTruthy();
  });
});

describe("public snapshot and devices", () => {
  it("serves published events only, with a version that changes on edits", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    await createTrack(ev.id, user.id, { name: "Gaming" });
    await upsertSpeaker(ev.id, user.id, { name: "Alice", bio: "Voice actor" });
    await upsertExhibitor(ev.id, user.id, { name: "Inkwell Studio", booth: "B12" });
    await expect(buildSnapshot(ev.slug)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await publicVersion(ev.slug)).toBeNull();
    await expect(registerDevice(ev.slug, { deviceId: uuid(), platform: "web" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await buildSnapshot(ev.slug, { preview: true })).event.showBadge).toBe(true);

    await publishEvent(ev.id, user.id);
    const v1 = await publicVersion(ev.slug);
    const snap = snapshotSchema.parse(await buildSnapshot(ev.slug));
    expect(snap.exhibitors[0]).toMatchObject({ name: "Inkwell Studio", booth: "B12" });
    expect(snap.event.pushEnabled).toBe(false);
    await upsertExhibitor(ev.id, user.id, { name: "Pixel Forge" });
    expect(await publicVersion(ev.slug)).toBeGreaterThan(v1!);
  });

  it("rejects malformed registrations and moving a device between events", async () => {
    const { user, orgId } = await makeOrganizer();
    const a = await makeEvent(orgId, user.id);
    const b = await makeEvent(orgId, user.id);
    await publishEvent(a.id, user.id);
    await publishEvent(b.id, user.id);
    await expect(registerDevice(a.slug, { deviceId: "not-a-uuid", platform: "ios" })).rejects.toThrow();
    await expect(registerDevice(a.slug, { deviceId: uuid(), platform: "ios", pushToken: "random" })).rejects.toThrow();
    const id = uuid();
    await registerDevice(a.slug, { deviceId: id, platform: "web" });
    await expect(registerDevice(b.slug, { deviceId: id, platform: "web" })).rejects.toMatchObject({ code: "CONFLICT" });
    await deleteDevice(a.slug, id);
    expect(await db.device.count()).toBe(0);
  });

  it("aggregates favorites anonymously for paid plans", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    await importSessionsCsv(ev.id, user.id, CSV, "append");
    await publishEvent(ev.id, user.id);
    await expect(analytics(ev.id, user.id)).rejects.toMatchObject({ code: "PLAN_LIMIT" });
    await setPlan(ev.id, "COMMUNITY");
    const [s1, s2] = await db.session.findMany({ where: { eventId: ev.id }, orderBy: { title: "asc" } });
    await registerDevice(ev.slug, { deviceId: uuid(), platform: "ios", favoriteSessionIds: [s1!.id, s2!.id] });
    await registerDevice(ev.slug, { deviceId: uuid(), platform: "web", favoriteSessionIds: [s2!.id] });
    const a = await analytics(ev.id, user.id);
    expect(a.devices).toEqual({ ios: 1, web: 1 });
    expect(a.sessions[0]).toMatchObject({ id: s2!.id, favorites: 2 });
  });
});

describe("billing and lifecycle", () => {
  it("upgrades on paid checkout, idempotently, never downgrades", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    const evt = (id: string, plan: string, payment_status = "paid") =>
      ({ id, type: "checkout.session.completed", data: { object: { id: `cs_${id}`, payment_status, metadata: { eventId: ev.id, plan } } } }) as unknown as Stripe.Event;
    await handleStripeEvent(evt("e0", "PRO", "unpaid"));
    expect((await db.event.findUniqueOrThrow({ where: { id: ev.id } })).plan).toBe("FREE");
    await handleStripeEvent(evt("e1", "PRO"));
    expect(await handleStripeEvent(evt("e1", "PRO"))).toEqual({ duplicate: true });
    await handleStripeEvent(evt("e2", "COMMUNITY"));
    expect(await db.event.findUniqueOrThrow({ where: { id: ev.id } })).toMatchObject({ plan: "PRO", stripeCheckoutSessionId: "cs_e1" });
    void user;
  });

  it("archives events 30 days after they end and makes them read-only", async () => {
    const { user, orgId } = await makeOrganizer();
    const ev = await makeEvent(orgId, user.id);
    expect(await archiveFinishedEvents("2027-04-13")).toBe(0);
    expect(await archiveFinishedEvents("2027-04-14")).toBe(1);
    await expect(createRoom(ev.id, user.id, { name: "Late" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
