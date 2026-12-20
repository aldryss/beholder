import Link from "next/link";
import { COMPANIES, COMPANY_IDS } from "@/lib/grading/companies";
import { requireUser } from "@/server/session";
import { listSubmissions } from "@/server/services/submissions";
import { createSubmissionAction } from "../actions";
import { Flash } from "../Flash";

export const metadata = { title: "Submissions" };

export default async function Submissions({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const [{ error }, list] = await Promise.all([searchParams, listSubmissions(user.id)]);
  return (
    <>
      <h1>Submissions</h1>
      <p className="muted">Plan a box: one shipment shared by every card, so you can see which cards earn their place.</p>
      <Flash error={error} />
      <ul>
        {list.map((s) => (
          <li key={s.id}>
            <Link href={`/submissions/${s.id}`}>{s.name}</Link>{" "}
            <span className="small muted">
              {s.company} · {s._count.cards} cards · {s.status.toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
      <h2>New submission</h2>
      <form action={createSubmissionAction} className="card">
        <div className="row">
          <input name="name" placeholder="e.g. Spring PSA box" required maxLength={80} style={{ flex: 2 }} />
          <select name="company" style={{ flex: 1 }}>
            {COMPANY_IDS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select name="tierId" style={{ flex: 1 }} defaultValue="">
            <option value="">Cheapest tier per card</option>
            {COMPANY_IDS.flatMap((c) =>
              COMPANIES[c].tiers.map((t) => (
                <option key={`${c}-${t.id}`} value={t.id}>
                  {c} {t.name}
                </option>
              )),
            )}
          </select>
          <input name="shipment" inputMode="decimal" placeholder="Shipping + insurance, both ways" defaultValue="40" style={{ flex: 1 }} />
        </div>
        <button type="submit" style={{ marginTop: 8 }}>
          Create
        </button>
      </form>
    </>
  );
}
