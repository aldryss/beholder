import type { Room, Speaker, Track } from "@prisma/client";

export interface SessionDefaults {
  title?: string;
  description?: string | null;
  date?: string;
  startTime?: string;
  endTime?: string;
  roomId?: string | null;
  trackId?: string | null;
  speakerIds?: string[];
  tags?: string[];
  status?: "SCHEDULED" | "CANCELLED";
  isFull?: boolean;
}

export function SessionForm({
  action,
  days,
  rooms,
  tracks,
  speakers,
  defaults = {},
  submit,
  timezone,
}: {
  action: (f: FormData) => Promise<void>;
  days: string[];
  rooms: Room[];
  tracks: Track[];
  speakers: Speaker[];
  defaults?: SessionDefaults;
  submit: string;
  timezone: string;
}) {
  return (
    <form action={action} className="card">
      <label htmlFor="title">Title</label>
      <input id="title" name="title" required maxLength={200} defaultValue={defaults.title} />
      <div className="row">
        <div style={{ flex: 1 }}>
          <label htmlFor="date">Day</label>
          <select id="date" name="date" defaultValue={defaults.date ?? days[0]}>
            {days.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="startTime">Start ({timezone})</label>
          <input id="startTime" name="startTime" type="time" required defaultValue={defaults.startTime} />
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="endTime">End</label>
          <input id="endTime" name="endTime" type="time" required defaultValue={defaults.endTime} />
        </div>
      </div>
      <div className="row">
        <div style={{ flex: 1 }}>
          <label htmlFor="roomId">Room</label>
          <select id="roomId" name="roomId" defaultValue={defaults.roomId ?? ""}>
            <option value="">—</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="trackId">Track</label>
          <select id="trackId" name="trackId" defaultValue={defaults.trackId ?? ""}>
            <option value="">—</option>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {speakers.length > 0 && (
        <>
          <label>Speakers</label>
          <div className="row">
            {speakers.map((s) => (
              <label key={s.id} className="row small" style={{ fontWeight: 400, margin: 0 }}>
                <input type="checkbox" name="speakerIds" value={s.id} defaultChecked={defaults.speakerIds?.includes(s.id)} /> {s.name}
              </label>
            ))}
          </div>
        </>
      )}
      <label htmlFor="description">Description</label>
      <textarea id="description" name="description" maxLength={5000} defaultValue={defaults.description ?? ""} />
      <label htmlFor="tags">Tags (comma separated)</label>
      <input id="tags" name="tags" defaultValue={defaults.tags?.join(", ")} />
      <div className="row" style={{ marginTop: 12 }}>
        <label className="row small" style={{ fontWeight: 400, margin: 0 }}>
          <input type="checkbox" name="isFull" defaultChecked={defaults.isFull} /> Full
        </label>
        <label className="row small" style={{ fontWeight: 400, margin: 0 }}>
          <input type="checkbox" name="status" value="CANCELLED" defaultChecked={defaults.status === "CANCELLED"} /> Cancelled
        </label>
      </div>
      <div style={{ marginTop: 16 }}>
        <button type="submit">{submit}</button>
      </div>
    </form>
  );
}
