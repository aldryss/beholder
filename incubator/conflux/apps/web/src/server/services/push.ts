import type { Prisma } from "@prisma/client";
import { db } from "../db";

/**
 * Push notifications go through a persisted outbox (PushMessage) so that a provider outage
 * never loses a schedule change. The cron route drains it with `processOutbox`.
 */

export interface PushTicket {
  status: "ok" | "error";
  /** Expo error code, e.g. DeviceNotRegistered. */
  error?: string;
  message?: string;
}

export interface OutgoingPush {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export type PushSender = (messages: OutgoingPush[]) => Promise<PushTicket[]>;

export const MAX_ATTEMPTS = 3;
export const MAX_ANNOUNCEMENT_PUSHES_PER_DAY = 10;

/** Expo push service sender. Batches of up to 100 messages per request (Expo limit). */
export const expoSender: PushSender = async (messages) => {
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
    },
    body: JSON.stringify(messages.map((m) => ({ ...m, sound: "default", priority: "high" }))),
  });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}`);
  const json = (await res.json()) as { data: Array<{ status: "ok" | "error"; message?: string; details?: { error?: string } }> };
  return json.data.map((t) => ({ status: t.status, error: t.details?.error, message: t.message }));
};

const pushable = { pushToken: { not: null }, pushDisabledAt: null } satisfies Prisma.DeviceWhereInput;

/** Queue a notification to every device that favorited the session. */
export async function enqueueForFavorites(
  tx: Prisma.TransactionClient,
  event: { id: string; slug: string },
  sessionId: string,
  title: string,
  body: string,
): Promise<number> {
  const devices = await tx.device.findMany({ where: { eventId: event.id, ...pushable, favoriteSessionIds: { has: sessionId } }, select: { id: true } });
  if (devices.length) {
    // `slug` lets the app open the right event when the notification is tapped.
    await tx.pushMessage.createMany({
      data: devices.map((d) => ({ eventId: event.id, deviceId: d.id, title, body, data: { type: "session", slug: event.slug, sessionId } })),
    });
  }
  return devices.length;
}

/** Queue a notification to every device of the event that accepted notifications. */
export async function enqueueForAll(tx: Prisma.TransactionClient, event: { id: string; slug: string }, title: string, body: string, data: Record<string, string>) {
  const devices = await tx.device.findMany({ where: { eventId: event.id, ...pushable }, select: { id: true } });
  if (devices.length) {
    await tx.pushMessage.createMany({ data: devices.map((d) => ({ eventId: event.id, deviceId: d.id, title, body, data: { ...data, slug: event.slug } })) });
  }
  return devices.length;
}

/**
 * Send pending messages. Safe to call repeatedly; failed sends are retried up to MAX_ATTEMPTS.
 * Devices rejected by Apple/Google (DeviceNotRegistered) are disabled.
 * Single-runner assumption (one cron); see docs for the multi-worker variant (SKIP LOCKED).
 */
export async function processOutbox(sender: PushSender = expoSender, batchLimit = 1000) {
  const pending = await db.pushMessage.findMany({
    where: { status: "PENDING", attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "asc" },
    take: batchLimit,
    include: { device: { select: { id: true, pushToken: true, pushDisabledAt: true } } },
  });
  const stats = { sent: 0, failed: 0, retried: 0, disabledDevices: 0 };

  for (let i = 0; i < pending.length; i += 100) {
    const chunk = pending.slice(i, i + 100);
    const sendable = chunk.filter((m) => m.device.pushToken && !m.device.pushDisabledAt);
    const skipped = chunk.filter((m) => !sendable.includes(m));
    if (skipped.length) {
      await db.pushMessage.updateMany({ where: { id: { in: skipped.map((m) => m.id) } }, data: { status: "FAILED", error: "Device has no active push token" } });
      stats.failed += skipped.length;
    }
    if (!sendable.length) continue;

    let tickets: PushTicket[];
    try {
      tickets = await sender(
        sendable.map((m) => ({ to: m.device.pushToken!, title: m.title, body: m.body, data: (m.data as Record<string, unknown>) ?? undefined })),
      );
    } catch (e) {
      // Whole batch failed (network, 5xx): count an attempt, retry later.
      for (const m of sendable) {
        const attempts = m.attempts + 1;
        await db.pushMessage.update({
          where: { id: m.id },
          data: { attempts, error: (e as Error).message, status: attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING" },
        });
      }
      stats.retried += sendable.length;
      continue;
    }

    await db.$transaction(async (tx) => {
      for (const [idx, m] of sendable.entries()) {
        const t = tickets[idx];
        if (t?.status === "ok") {
          await tx.pushMessage.update({ where: { id: m.id }, data: { status: "SENT", sentAt: new Date(), attempts: m.attempts + 1 } });
          stats.sent++;
          continue;
        }
        await tx.pushMessage.update({
          where: { id: m.id },
          data: { status: "FAILED", attempts: m.attempts + 1, error: t?.error ?? t?.message ?? "Unknown error" },
        });
        stats.failed++;
        if (t?.error === "DeviceNotRegistered") {
          await tx.device.update({ where: { id: m.device.id }, data: { pushDisabledAt: new Date() } });
          stats.disabledDevices++;
        }
      }
    });
  }
  return stats;
}
