import { z } from "zod";

/**
 * Public event snapshot: everything an attendee client needs, in one cacheable document.
 * Shared by the web API (producer), the PWA and the mobile app (consumers).
 * Bump SNAPSHOT_SCHEMA_VERSION on breaking changes; clients refuse unknown major versions.
 */
export const SNAPSHOT_SCHEMA_VERSION = 1;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.iso.datetime();

export const snapshotSchema = z.object({
  schemaVersion: z.literal(SNAPSHOT_SCHEMA_VERSION),
  contentVersion: z.number().int(),
  generatedAt: instant,
  event: z.object({
    slug: z.string(),
    name: z.string(),
    tagline: z.string().nullable(),
    description: z.string().nullable(),
    timezone: z.string(),
    startDate: isoDate,
    endDate: isoDate,
    venueName: z.string().nullable(),
    venueAddress: z.string().nullable(),
    accentColor: z.string().nullable(),
    logoUrl: z.string().nullable(),
    mapImageUrl: z.string().nullable(),
    pushEnabled: z.boolean(),
    showBadge: z.boolean(),
  }),
  rooms: z.array(z.object({ id: z.string(), name: z.string(), mapX: z.number().nullable(), mapY: z.number().nullable() })),
  tracks: z.array(z.object({ id: z.string(), name: z.string(), color: z.string() })),
  speakers: z.array(z.object({ id: z.string(), name: z.string(), bio: z.string().nullable(), photoUrl: z.string().nullable() })),
  sessions: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string().nullable(),
      startsAt: instant,
      endsAt: instant,
      roomId: z.string().nullable(),
      trackId: z.string().nullable(),
      speakerIds: z.array(z.string()),
      tags: z.array(z.string()),
      status: z.enum(["SCHEDULED", "CANCELLED"]),
      isFull: z.boolean(),
    }),
  ),
  exhibitors: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      booth: z.string().nullable(),
      category: z.string().nullable(),
      description: z.string().nullable(),
      url: z.string().nullable(),
    }),
  ),
  announcements: z.array(z.object({ id: z.string(), title: z.string(), body: z.string(), createdAt: instant })),
  changes: z.array(z.object({ id: z.string(), sessionId: z.string(), message: z.string(), createdAt: instant })),
});

export type Snapshot = z.infer<typeof snapshotSchema>;
export type SnapshotSession = Snapshot["sessions"][number];

/** Device registration sent by the PWA and the mobile app. */
export const deviceRegistrationSchema = z.object({
  deviceId: z.uuid(),
  platform: z.enum(["ios", "android", "web"]),
  pushToken: z
    .string()
    .regex(/^ExponentPushToken\[[^\]]+\]$/)
    .nullable()
    .default(null),
  favoriteSessionIds: z.array(z.string().max(40)).max(500).default([]),
});
export type DeviceRegistration = z.infer<typeof deviceRegistrationSchema>;

/** Convert snapshot instants back to Date for the scheduling helpers. */
export function hydrateSessions(snapshot: Snapshot) {
  return snapshot.sessions.map((s) => ({ ...s, startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt) }));
}
