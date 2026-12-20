import { localDate, localTime } from "./time";

export interface SessionState {
  title: string;
  startsAt: Date;
  endsAt: Date;
  roomName: string | null;
  status: "SCHEDULED" | "CANCELLED";
}

export type ChangeKind = "cancelled" | "restored" | "moved_room" | "rescheduled";

export interface SessionChange {
  kinds: ChangeKind[];
  /** Short text for push notifications and the changes feed. */
  message: string;
}

/**
 * Attendee-relevant difference between two versions of a published session.
 * Returns null when nothing attendees care about changed (e.g. description edits).
 */
export function diffSession(before: SessionState, after: SessionState, tz: string): SessionChange | null {
  const kinds: ChangeKind[] = [];
  if (before.status !== after.status) kinds.push(after.status === "CANCELLED" ? "cancelled" : "restored");
  if (after.status !== "CANCELLED") {
    if (before.roomName !== after.roomName) kinds.push("moved_room");
    if (before.startsAt.getTime() !== after.startsAt.getTime() || before.endsAt.getTime() !== after.endsAt.getTime()) {
      kinds.push("rescheduled");
    }
  }
  if (kinds.length === 0) return null;

  const when = (d: Date) => {
    const sameDay = localDate(before.startsAt, tz) === localDate(d, tz);
    const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
    return sameDay ? localTime(d, tz) : `${day} ${localTime(d, tz)}`;
  };
  let message: string;
  if (kinds.includes("cancelled")) message = `${after.title} — cancelled`;
  else {
    const parts: string[] = [];
    if (kinds.includes("restored")) parts.push("back on the schedule");
    if (kinds.includes("moved_room")) parts.push(after.roomName ? `moved to ${after.roomName}` : "room to be announced");
    if (kinds.includes("rescheduled")) parts.push(`now at ${when(after.startsAt)}`);
    else if (kinds.includes("moved_room") || kinds.includes("restored")) parts.push(when(after.startsAt));
    message = `${after.title} — ${parts.join(", ")}`;
  }
  return { kinds, message };
}
