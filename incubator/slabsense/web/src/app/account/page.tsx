import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { billingEnabled } from "@/server/services/billing";
import { accuracy } from "@/server/services/cards";
import { PACKS } from "@/server/services/credits";
import { buyPackAction, settingsAction } from "../actions";
import { Flash } from "../Flash";

export const metadata = { title: "Account" };

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; paid?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [me, acc] = await Promise.all([db.user.findUniqueOrThrow({ where: { id: user.id } }), accuracy(user.id)]);
  return (
    <>
      <h1>Account</h1>
      <Flash error={sp.error} ok={sp.ok} />
      {sp.paid && <div className="alert success">Payment received — credits are added within a few seconds.</div>}
      <div className="grid">
        <div className="card">
          <div className="small muted">Analysis credits</div>
          <div className="kpi">{me.credits}</div>
        </div>
        <div className="card">
          <div className="small muted">Prediction accuracy ({acc.n} graded)</div>
          <div className="kpi">{acc.n ? `${Math.round(acc.withinOne * 100)}% ±1` : "—"}</div>
          {acc.n > 0 && (
            <div className="small muted">
              exact {Math.round(acc.exact * 100)}% · bias {acc.meanError > 0 ? "+" : ""}
              {acc.meanError.toFixed(2)}
            </div>
          )}
        </div>
      </div>

      <h2>Buy credits</h2>
      <div className="grid">
        {(Object.keys(PACKS) as Array<keyof typeof PACKS>).map((p) => (
          <form key={p} action={buyPackAction} className="card">
            <input type="hidden" name="pack" value={p} />
            <strong>{PACKS[p].label}</strong>
            <p className="muted">{PACKS[p].priceLabel}</p>
            <button type="submit" disabled={!billingEnabled()}>
              {billingEnabled() ? "Buy" : "Billing not configured"}
            </button>
          </form>
        ))}
      </div>

      <h2>Decision settings</h2>
      <form action={settingsAction} className="card">
        <div className="row">
          <label style={{ flex: 1 }}>
            Currency
            <select name="currency" defaultValue={me.currency}>
              {["USD", "EUR", "GBP", "CAD", "AUD", "JPY"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label style={{ flex: 1 }}>
            Marketplace fee when selling (%)
            <input name="sellFee" inputMode="decimal" defaultValue={(me.sellFeeRate * 100).toFixed(1)} />
          </label>
          <label style={{ flex: 1 }}>
            Shipping and insurance per card
            <input name="shipping" inputMode="decimal" defaultValue={me.shippingPerCardCents / 100} />
          </label>
          <label style={{ flex: 1 }}>
            Minimum gain to grade
            <input name="minGain" inputMode="decimal" defaultValue={me.minGainCents / 100} />
          </label>
        </div>
        <label className="row small" style={{ fontWeight: 400 }}>
          <input type="checkbox" name="trainingConsent" defaultChecked={me.trainingConsent} /> Allow my photos and grades to be used to improve the estimates (optional)
        </label>
        <button type="submit">Save settings</button>
      </form>
    </>
  );
}
