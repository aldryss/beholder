import { localTime } from "@conflux/core";
import { AppError } from "@/server/errors";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { analytics } from "@/server/services/attendee";
import { EventNav } from "../../EventNav";

export default async function Analytics({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const ctx = await guard(requireEventAccess(id, user.id, "read"));
  let data: Awaited<ReturnType<typeof analytics>> | null = null;
  try {
    data = await analytics(id, user.id);
  } catch (e) {
    if (!(e instanceof AppError && e.code === "PLAN_LIMIT")) throw e;
  }
  const max = Math.max(1, ...(data?.sessions.map((s) => s.favorites) ?? [1]));
  return (
    <>
      <EventNav eventId={id} name={ctx.event.name} current="/analytics" />
      {!data ? (
        <p className="muted">Analytics are available on Community and Pro plans.</p>
      ) : (
        <>
          <div className="grid">
            {(["ios", "android", "web"] as const).map((p) => (
              <div key={p} className="card">
                <div className="muted small">{p} devices</div>
                <div className="kpi">{data.devices[p] ?? 0}</div>
              </div>
            ))}
          </div>
          <h2>Most starred sessions</h2>
          <p className="small">
            <a href={`/api/events/${id}/analytics`}>Download CSV</a>
          </p>
          <div className="card" style={{ padding: 0, overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Room</th>
                  <th>Favorites</th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.slice(0, 50).map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.title}
                      <div className="small muted">
                        {localTime(s.startsAt, ctx.event.timezone)} · {s.track ?? "—"}
                      </div>
                    </td>
                    <td>
                      {s.room ?? "—"}
                      {s.capacity ? <div className="small muted">{s.capacity} seats</div> : null}
                    </td>
                    <td style={{ minWidth: 160 }}>
                      <div className="progress">
                        <span style={{ width: `${(s.favorites / max) * 100}%`, background: "var(--accent)" }} />
                      </div>
                      <span className="small">{s.favorites}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>By track</h2>
          <ul>
            {data.byTrack.map((t) => (
              <li key={t.track}>
                {t.track}: {t.favorites}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
