import Link from "next/link";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { listCards } from "@/server/services/cards";
import { createCardAction } from "../actions";
import { Flash } from "../Flash";
import { money, VERDICT_LABEL } from "../Money";

export const metadata = { title: "Cards" };

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const [{ error }, cards, me] = await Promise.all([searchParams, listCards(user.id), db.user.findUniqueOrThrow({ where: { id: user.id } })]);
  return (
    <>
      <h1>Your cards</h1>
      <Flash error={error} />
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Card</th>
              <th>Likely PSA</th>
              <th>Best option</th>
              <th className="num">Expected gain</th>
            </tr>
          </thead>
          <tbody>
            {cards.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  No card yet. Analyse your first one below.
                </td>
              </tr>
            )}
            {cards.map((v) => {
              const verdict = v.best?.recommendation ?? v.companies?.PSA.ev.recommendation ?? "NEED_PRICES";
              return (
                <tr key={v.card.id}>
                  <td>
                    <Link href={`/cards/${v.card.id}`}>{v.card.name}</Link>
                    <div className="small muted">{[v.card.setName, v.card.number].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{v.companies ? `${v.companies.PSA.estimate.mostLikely} (${v.companies.PSA.estimate.confidence})` : "—"}</td>
                  <td>
                    <span className={`verdict ${verdict}`} style={{ fontSize: "1rem" }}>
                      {VERDICT_LABEL[verdict]}
                    </span>
                    {v.best && <div className="small muted">{v.best.company} {v.best.tier?.name}</div>}
                  </td>
                  <td className="num">{v.best ? money(v.best.gainCents, me.currency) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Analyse a card</h2>
      <form action={createCardAction} className="card" encType="multipart/form-data">
        <p className="small muted">
          Lay the card flat on a dark, plain background, out of its sleeve if possible, phone parallel to the card, no flash. {me.credits} analysis credit(s)
          left.
        </p>
        <div className="row">
          <input name="name" placeholder="Card name, e.g. Charizard" required maxLength={120} style={{ flex: 2 }} />
          <input name="setName" placeholder="Set" maxLength={120} style={{ flex: 1 }} />
          <input name="number" placeholder="Number" maxLength={30} style={{ flex: 1 }} />
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <label style={{ flex: 1 }}>
            Front photo
            <input type="file" name="front" accept="image/jpeg,image/png,image/webp" required capture="environment" />
          </label>
          <label style={{ flex: 1 }}>
            Back photo (recommended)
            <input type="file" name="back" accept="image/jpeg,image/png,image/webp" capture="environment" />
          </label>
          <label style={{ flex: 1 }}>
            Raw value ({me.currency})
            <input name="raw" inputMode="decimal" placeholder="e.g. 40" />
          </label>
        </div>
        <button type="submit" style={{ marginTop: 12 }} disabled={me.credits < 1}>
          Analyse (1 credit)
        </button>
        {me.credits < 1 && (
          <p className="small">
            <Link href="/account">Buy credits</Link>
          </p>
        )}
      </form>
    </>
  );
}
