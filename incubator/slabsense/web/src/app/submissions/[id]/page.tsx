import Link from "next/link";
import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { submissionView } from "@/server/services/submissions";
import { addToSubmissionAction, removeFromSubmissionAction, submissionStatusAction } from "../../actions";
import { Flash } from "../../Flash";
import { money, VERDICT_LABEL } from "../../Money";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function SubmissionPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const v = await guard(submissionView(user.id, id));
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  const inBox = new Set(v.cards.map((c) => c.card.id));
  const candidates = await db.card.findMany({ where: { userId: user.id, id: { notIn: [...inBox] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } });
  const byId = new Map(v.batch.results.map((r) => [r.id, r.result]));
  const s = v.submission;

  return (
    <>
      <p className="small">
        <Link href="/submissions">← Submissions</Link>
      </p>
      <h1>{s.name}</h1>
      <p className="muted">
        {s.company} · {s.status.toLowerCase()} · shipment {money(s.shipmentCents, me.currency)} shared → {money(v.batch.shippingPerCardCents, me.currency)} per card
      </p>
      <Flash error={sp.error} ok={sp.ok} />
      <div className="grid">
        <div className="card">
          <div className="small muted">Grading fees</div>
          <div className="kpi">{money(v.batch.totalFeesCents, me.currency)}</div>
        </div>
        <div className="card">
          <div className="small muted">Expected gain, whole box</div>
          <div className="kpi">{money(v.batch.totalGainCents, me.currency)}</div>
        </div>
      </div>
      <div className="card" style={{ padding: 0, marginTop: 16, overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Card</th>
              <th>Tier</th>
              <th className="num">Expected gain</th>
              <th>Verdict</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {v.cards.map((c) => {
              const r = byId.get(c.card.id);
              return (
                <tr key={c.card.id}>
                  <td>
                    <Link href={`/cards/${c.card.id}`}>{c.card.name}</Link>
                  </td>
                  <td className="small">{r?.tier?.name ?? "—"}</td>
                  <td className="num">{r && r.recommendation !== "NEED_PRICES" ? money(r.gainCents, me.currency) : "—"}</td>
                  <td>{r && <span className={`verdict ${r.recommendation}`} style={{ fontSize: "0.95rem" }}>{VERDICT_LABEL[r.recommendation]}</span>}</td>
                  <td>
                    {s.status === "DRAFT" && (
                      <form action={removeFromSubmissionAction.bind(null, id, c.card.id)}>
                        <button className="danger small" type="submit">
                          Remove
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {s.status === "DRAFT" && candidates.length > 0 && (
        <form action={addToSubmissionAction.bind(null, id)} className="row" style={{ marginTop: 12 }}>
          <select name="cardId" style={{ flex: 1 }}>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit">Add card</button>
        </form>
      )}
      <div className="row" style={{ marginTop: 24 }}>
        {s.status === "DRAFT" && (
          <form action={submissionStatusAction.bind(null, id, "SENT")}>
            <button type="submit">Mark as sent</button>
          </form>
        )}
        {s.status === "SENT" && (
          <form action={submissionStatusAction.bind(null, id, "RETURNED")}>
            <button type="submit">Mark as returned</button>
          </form>
        )}
        {s.status === "RETURNED" && <p className="muted">Record each grade on the card pages to track prediction accuracy.</p>}
      </div>
    </>
  );
}
