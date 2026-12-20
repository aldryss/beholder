import { addDays, eachDay, localDate, localTime } from "@conflux/core";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { Flash } from "../../../../../Flash";
import { updateSessionAction } from "../../../actions";
import { EventNav } from "../../../EventNav";
import { SessionForm } from "../SessionForm";

type Props = { params: Promise<{ id: string; sessionId: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function EditSession({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id, sessionId } = await params;
  const sp = await searchParams;
  const { event } = await guard(requireEventAccess(id, user.id, "read"));
  const s = await db.session.findFirst({ where: { id: sessionId, eventId: id }, include: { speakers: true } });
  if (!s) notFound();
  const [rooms, tracks, speakers] = await Promise.all([
    db.room.findMany({ where: { eventId: id }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
    db.track.findMany({ where: { eventId: id }, orderBy: { name: "asc" } }),
    db.speaker.findMany({ where: { eventId: id }, orderBy: { name: "asc" } }),
  ]);
  const tz = event.timezone;
  return (
    <>
      <EventNav eventId={id} name={event.name} current="/program" />
      <Flash error={sp.error} ok={sp.ok} />
      {event.status === "PUBLISHED" && (
        <p className="small muted">This event is live: changing the time or room, or cancelling, notifies attendees who starred this session.</p>
      )}
      <SessionForm
        action={updateSessionAction.bind(null, id, sessionId)}
        days={eachDay(addDays(event.startDate, -1), addDays(event.endDate, 1))}
        rooms={rooms}
        tracks={tracks}
        speakers={speakers}
        timezone={tz}
        submit="Save session"
        defaults={{
          title: s.title,
          description: s.description,
          date: localDate(s.startsAt, tz),
          startTime: localTime(s.startsAt, tz),
          endTime: localTime(s.endsAt, tz),
          roomId: s.roomId,
          trackId: s.trackId,
          speakerIds: s.speakers.map((x) => x.speakerId),
          tags: s.tags,
          status: s.status,
          isFull: s.isFull,
        }}
      />
    </>
  );
}
