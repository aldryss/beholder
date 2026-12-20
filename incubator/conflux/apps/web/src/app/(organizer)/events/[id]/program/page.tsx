import { addDays, detectConflicts, eachDay, groupByDay, localTime } from "@conflux/core";
import Link from "next/link";
import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { listSessions } from "@/server/services/program";
import { Flash } from "../../../../Flash";
import {
  createRoomAction,
  createSessionAction,
  createSpeakerAction,
  createTrackAction,
  deleteRoomAction,
  deleteSessionAction,
  deleteSpeakerAction,
  deleteTrackAction,
  importCsvAction,
  sessionFlagAction,
} from "../../actions";
import { EventNav } from "../../EventNav";
import { SessionForm } from "./SessionForm";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function ProgramPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await guard(requireEventAccess(id, user.id, "read"));
  const { event } = ctx;
  const [sessions, rooms, tracks, speakers] = await Promise.all([
    listSessions(id, user.id),
    db.room.findMany({ where: { eventId: id }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
    db.track.findMany({ where: { eventId: id }, orderBy: { name: "asc" } }),
    db.speaker.findMany({ where: { eventId: id }, orderBy: { name: "asc" } }),
  ]);
  const conflicts = detectConflicts(sessions.map((s) => ({ ...s, speakerIds: s.speakers.map((x) => x.speakerId) })));
  const inConflict = new Set(conflicts.flatMap((c) => c.sessionIds));
  const days = eachDay(addDays(event.startDate, -1), addDays(event.endDate, 1));
  const tz = event.timezone;

  return (
    <>
      <EventNav eventId={id} name={event.name} current="/program" />
      <Flash error={sp.error} ok={sp.ok} />
      <p className="small muted">
        Times shown in {tz}. {sessions.length}/{ctx.limits.maxSessions === Infinity ? "∞" : ctx.limits.maxSessions} sessions.
        {conflicts.length > 0 && <strong style={{ color: "var(--err)" }}> {conflicts.length} conflict(s) highlighted.</strong>}
      </p>

      {[...groupByDay(sessions, tz).entries()].map(([day, list]) => (
        <section key={day} className="day">
          <h2>{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(new Date(`${day}T00:00:00Z`))}</h2>
          <div className="card" style={{ padding: 0 }}>
            {list.map((s) => (
              <div key={s.id} className={`session-row ${s.status === "CANCELLED" ? "cancelled" : ""}`} style={inConflict.has(s.id) ? { background: "color-mix(in srgb, var(--err) 10%, transparent)" } : undefined}>
                <div className="small">
                  {localTime(s.startsAt, tz)}–{localTime(s.endsAt, tz)}
                  <div className="muted">{s.room?.name ?? "No room"}</div>
                </div>
                <div>
                  <Link href={`/events/${id}/program/${s.id}`} className="title">
                    {s.track && <span className="dot" style={{ background: s.track.color }} />}
                    {s.title}
                  </Link>
                  <div className="small muted">
                    {s.speakers.map((x) => x.speaker.name).join(", ")}
                    {s.isFull && <span className="badge review"> full</span>}
                    {inConflict.has(s.id) && <span className="badge stale"> conflict</span>}
                  </div>
                </div>
                <div className="row">
                  <form action={sessionFlagAction.bind(null, id, s.id, s.isFull ? "notFull" : "full")}>
                    <button className="secondary small" type="submit">
                      {s.isFull ? "Not full" : "Full"}
                    </button>
                  </form>
                  <form action={sessionFlagAction.bind(null, id, s.id, s.status === "CANCELLED" ? "restore" : "cancel")}>
                    <button className="danger small" type="submit">
                      {s.status === "CANCELLED" ? "Restore" : "Cancel"}
                    </button>
                  </form>
                  <form action={deleteSessionAction.bind(null, id, s.id)}>
                    <button className="danger small" type="submit" aria-label={`Delete ${s.title}`}>
                      ✕
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <h2>Import a spreadsheet (CSV)</h2>
      <form action={importCsvAction.bind(null, id)} className="card" encType="multipart/form-data">
        <p className="small muted">
          Columns: title, date, start, end (or duration), room, track, speakers, description, tags. French headers (titre, jour, début, fin, salle…) and Excel
          &quot;;&quot; separators work. All lines are checked before anything is imported.
        </p>
        <div className="row">
          <input type="file" name="file" accept=".csv,text/csv" required style={{ flex: 1 }} />
          <select name="mode" defaultValue="append" style={{ width: "auto" }}>
            <option value="append">Add to programme</option>
            <option value="replace" disabled={event.status === "PUBLISHED"}>
              Replace programme (drafts only)
            </option>
          </select>
          <button type="submit">Import</button>
        </div>
      </form>

      <h2>New session</h2>
      <SessionForm action={createSessionAction.bind(null, id)} days={days} rooms={rooms} tracks={tracks} speakers={speakers} submit="Add session" timezone={tz} />

      <div className="grid" style={{ marginTop: 24 }}>
        <div className="card">
          <strong>Rooms</strong>
          <ul>
            {rooms.map((r) => (
              <li key={r.id} className="row">
                {r.name} {r.capacity ? <span className="muted small">({r.capacity})</span> : null}
                <form action={deleteRoomAction.bind(null, id, r.id)}>
                  <button className="danger small" type="submit" aria-label={`Delete ${r.name}`}>
                    ✕
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createRoomAction.bind(null, id)} className="row">
            <input name="name" placeholder="Room name" required style={{ flex: 2 }} />
            <input name="capacity" type="number" min={1} placeholder="Seats" style={{ flex: 1 }} />
            <button type="submit">Add</button>
          </form>
        </div>
        <div className="card">
          <strong>Tracks</strong>
          <ul>
            {tracks.map((t) => (
              <li key={t.id} className="row">
                <span className="dot" style={{ background: t.color }} />
                {t.name}
                <form action={deleteTrackAction.bind(null, id, t.id)}>
                  <button className="danger small" type="submit" aria-label={`Delete ${t.name}`}>
                    ✕
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createTrackAction.bind(null, id)} className="row">
            <input name="name" placeholder="Track name" required style={{ flex: 1 }} />
            <button type="submit">Add</button>
          </form>
        </div>
        <div className="card">
          <strong>Speakers and guests</strong>
          <ul>
            {speakers.map((s) => (
              <li key={s.id} className="row">
                {s.name}
                <form action={deleteSpeakerAction.bind(null, id, s.id)}>
                  <button className="danger small" type="submit" aria-label={`Delete ${s.name}`}>
                    ✕
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createSpeakerAction.bind(null, id)}>
            <input name="name" placeholder="Name" required />
            <input name="photoUrl" type="url" placeholder="Photo URL (optional)" style={{ marginTop: 6 }} />
            <textarea name="bio" placeholder="Bio (optional)" style={{ marginTop: 6, minHeight: 48 }} />
            <button type="submit" style={{ marginTop: 6 }}>
              Add
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
