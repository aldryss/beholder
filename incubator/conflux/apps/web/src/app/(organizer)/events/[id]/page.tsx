import { PLANS } from "@conflux/core";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { billingEnabled } from "@/server/services/billing";
import { eventOverview } from "@/server/services/events";
import { Flash } from "../../../Flash";
import { checkoutAction, publishAction, unpublishAction } from "../actions";
import { EventNav } from "../EventNav";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string; paid?: string }> };

const money = (cents: number) => `$${cents / 100}`;

export default async function EventPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const o = await guard(eventOverview(id, user.id));
  const { event } = o;
  const publicUrl = `${process.env.APP_URL ?? "http://localhost:3000"}/e/${event.slug}`;
  const checklist: Array<[boolean, string]> = [
    [o.counts.rooms > 0, "Add rooms"],
    [o.counts.sessions > 0, "Add or import sessions"],
    [o.conflicts.length === 0, "Resolve schedule conflicts"],
    [Boolean(event.mapImageUrl), "Add a venue map"],
    [o.blockers.length === 0, "Fit your plan limits"],
    [event.status === "PUBLISHED", "Publish"],
  ];

  return (
    <>
      <EventNav eventId={id} name={event.name} current="" />
      <Flash error={sp.error} ok={sp.ok} />
      {sp.paid && <div className="alert success">Payment received — your plan will update within a few seconds.</div>}

      <div className="grid">
        <div className="card">
          <div className="muted small">Status</div>
          <div className="kpi">{event.status.toLowerCase()}</div>
        </div>
        <div className="card">
          <div className="muted small">Sessions</div>
          <div className="kpi">{o.counts.sessions}</div>
        </div>
        <div className="card">
          <div className="muted small">Devices</div>
          <div className="kpi">{o.devices}</div>
        </div>
        <div className="card">
          <div className="muted small">Plan</div>
          <div className="kpi">{event.plan.toLowerCase()}</div>
        </div>
      </div>

      <h2>Launch checklist</h2>
      <ul className="checklist card" style={{ listStyle: "none" }}>
        {checklist.map(([done, label]) => (
          <li key={label}>
            {done ? "✅" : "⬜"} {label}
          </li>
        ))}
      </ul>

      {o.conflicts.length > 0 && (
        <>
          <h2>Schedule conflicts ({o.conflicts.length})</h2>
          <div className="alert error">
            Two sessions share a room or a speaker at the same time. Open the programme to fix them; conflicts do not block publishing.
          </div>
        </>
      )}

      <h2>Publication</h2>
      <div className="card">
        {o.blockers.length > 0 && (
          <div className="alert error">
            Your {event.plan.toLowerCase()} plan does not fit this event: {o.blockers.join("; ")}. Recommended: {o.recommendedPlan.toLowerCase()}.
          </div>
        )}
        <p>
          Public link: <a href={`/e/${event.slug}`}>{publicUrl}</a> {event.status !== "PUBLISHED" && <span className="muted small">(preview only while draft)</span>}
        </p>
        <div className="row">
          {event.status === "PUBLISHED" ? (
            <form action={unpublishAction.bind(null, id)}>
              <button className="secondary" type="submit">
                Unpublish
              </button>
            </form>
          ) : (
            event.status === "DRAFT" && (
              <form action={publishAction.bind(null, id)}>
                <button type="submit" disabled={o.blockers.length > 0}>
                  Publish
                </button>
              </form>
            )
          )}
          <a className="button secondary" href={`/api/events/${id}/qr`} target="_blank" rel="noreferrer">
            QR code to print
          </a>
        </div>
      </div>

      {o.role === "OWNER" && event.plan !== "PRO" && (
        <>
          <h2>Upgrade this event</h2>
          <div className="grid">
            {(["COMMUNITY", "PRO"] as const)
              .filter((p) => p !== event.plan)
              .map((p) => (
                <form key={p} action={checkoutAction.bind(null, id)} className="card">
                  <input type="hidden" name="plan" value={p} />
                  <strong>
                    {p.toLowerCase()} — {money(PLANS[p].priceCents)}
                  </strong>
                  <p className="small muted">
                    {PLANS[p].maxSessions === Infinity ? "Unlimited" : PLANS[p].maxSessions} sessions · push notifications · branding · analytics. One-time payment for this
                    event.
                  </p>
                  <button type="submit" disabled={!billingEnabled()}>
                    {billingEnabled() ? "Pay and upgrade" : "Billing not configured"}
                  </button>
                </form>
              ))}
          </div>
        </>
      )}
    </>
  );
}
