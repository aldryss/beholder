import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";
import { Flash } from "../../../../Flash";
import { createAnnouncementAction, deleteAnnouncementAction } from "../../actions";
import { EventNav } from "../../EventNav";

export default async function Announcements({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await guard(requireEventAccess(id, user.id, "read"));
  const list = await db.announcement.findMany({ where: { eventId: id }, orderBy: { createdAt: "desc" } });
  return (
    <>
      <EventNav eventId={id} name={ctx.event.name} current="/announcements" />
      <Flash error={sp.error} ok={sp.ok} />
      <form action={createAnnouncementAction.bind(null, id)} className="card">
        <input name="title" placeholder="Title" required maxLength={120} />
        <textarea name="body" placeholder="Message" required maxLength={2000} style={{ marginTop: 8 }} />
        <label className="row small" style={{ fontWeight: 400 }}>
          <input type="checkbox" name="push" disabled={!ctx.limits.push || ctx.event.status !== "PUBLISHED"} /> Send a push notification to every attendee
          {!ctx.limits.push && " (paid plans)"}
          {ctx.limits.push && ctx.event.status !== "PUBLISHED" && " (after publishing)"}
        </label>
        <button type="submit">Publish announcement</button>
      </form>
      {list.map((a) => (
        <div key={a.id} className="card" style={{ marginTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <strong>{a.title}</strong>
            <span className="small muted">
              {a.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC {a.pushed && "· notified"}
            </span>
          </div>
          <p style={{ whiteSpace: "pre-wrap" }}>{a.body}</p>
          <form action={deleteAnnouncementAction.bind(null, id, a.id)}>
            <button className="danger small" type="submit">
              Delete
            </button>
          </form>
        </div>
      ))}
    </>
  );
}
