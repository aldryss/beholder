import Link from "next/link";
import { requireUser } from "@/server/session";
import { listEvents } from "@/server/services/events";
import { userOrgs } from "@/server/services/users";
import { Flash } from "../../Flash";
import { addEditorAction, createEventAction } from "../events/actions";
import { EventForm } from "../events/EventForm";

export const metadata = { title: "Events" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [membership] = await userOrgs(user.id);
  const events = membership ? await listEvents(membership.orgId, user.id) : [];
  return (
    <>
      <h1>{membership?.org.name ?? "Your events"}</h1>
      <Flash error={sp.error} ok={sp.ok} />
      {events.length === 0 && <p className="muted">No event yet: create your first one below.</p>}
      <div className="grid">
        {events.map((e) => (
          <Link key={e.id} href={`/events/${e.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <strong>{e.name}</strong>
            <div className="small muted">
              {e.startDate} → {e.endDate} · {e.status.toLowerCase()} · {e.plan.toLowerCase()}
            </div>
            <div className="small muted">
              {e._count.sessions} sessions · {e._count.devices} devices
            </div>
          </Link>
        ))}
      </div>
      <h2>New event</h2>
      <EventForm action={createEventAction} submit="Create event" branding={false} />
      {membership?.role === "OWNER" && (
        <>
          <h2>Team</h2>
          <form action={addEditorAction.bind(null, membership.orgId)} className="card row">
            <input name="email" type="email" required placeholder="Email of a registered user" style={{ flex: 1 }} />
            <button type="submit">Add editor</button>
          </form>
        </>
      )}
    </>
  );
}
