import Link from "next/link";
import { COMPANIES, COMPANY_IDS, GRADES } from "@/lib/grading/companies";
import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { cardView } from "@/server/services/cards";
import { deleteCardAction, outcomeAction, pricesAction, reanalyzeAction, updateCardAction } from "../../actions";
import { Flash } from "../../Flash";
import { money, VERDICT_LABEL } from "../../Money";

const pctRatio = (r: number) => `${Math.round(r * 100)}/${Math.round((1 - r) * 100)}`;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function CardPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const v = await guard(cardView(user.id, id));
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  const cur = me.currency;
  const m = v.measurements;
  const best = v.best;

  return (
    <>
      <p className="small">
        <Link href="/cards">← Cards</Link>
      </p>
      <h1>{v.card.name}</h1>
      <Flash error={sp.error} ok={sp.ok} />

      <div className="card">
        {best ? (
          <>
            <div className={`verdict ${best.recommendation}`}>
              {VERDICT_LABEL[best.recommendation]}: {best.company} {best.tier?.name}
            </div>
            <p>
              Expected gain <strong>{money(best.gainCents, cur)}</strong> vs selling raw, for {money(best.costCents, cur)} spent (ROI{" "}
              {Math.round(best.roi * 100)}%). Chance of losing money: <strong>{Math.round(best.probabilityOfLoss * 100)}%</strong>.
            </p>
            {best.notes.map((n) => (
              <p key={n} className="small muted">
                ⚠ {n}
              </p>
            ))}
          </>
        ) : (
          <p className="verdict NEED_PRICES">Enter the raw value and a few graded sold prices below to get a recommendation.</p>
        )}
      </div>

      <div className="photos" style={{ marginTop: 16 }}>
        {v.card.images.map((img) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={img.storageKey} src={`/api/images/${img.storageKey}`} alt={`${v.card.name} ${img.side.toLowerCase()}`} />
        ))}
      </div>

      {m && (
        <>
          <h2>Measurements</h2>
          <div className="grid">
            {(["front", "back"] as const).map((sideName) => {
              const s = m[sideName];
              if (!s) return (
                <div key={sideName} className="card muted">
                  No {sideName} photo.
                </div>
              );
              return (
                <div key={sideName} className="card">
                  <strong>{sideName === "front" ? "Front" : "Back"}</strong>
                  {s.centering ? (
                    <p className="small">
                      Centering L/R {pctRatio(s.centering.lr)} · T/B {pctRatio(s.centering.tb)}
                      <br />
                      <span className="muted">
                        borders {s.centering.leftMm} / {s.centering.rightMm} mm · {s.centering.topMm} / {s.centering.bottomMm} mm
                      </span>
                    </p>
                  ) : (
                    <p className="small muted">Centering not measurable (borderless card or low contrast).</p>
                  )}
                  {s.wear &&
                    (s.wear.reliable ? (
                      <p className="small">
                        Worst corner whitening {Math.round(Math.max(...Object.values(s.wear.corners)) * 100)}% · worst edge{" "}
                        {Math.round(Math.max(...Object.values(s.wear.edges)) * 100)}%
                      </p>
                    ) : (
                      <p className="small muted">Whitening not measurable on white/silver borders: check corners by eye.</p>
                    ))}
                  {s.quality && s.quality.issues.length > 0 && <p className="small" style={{ color: "var(--warn)" }}>Photo issues: {s.quality.issues.join(", ")}. Retake for a better estimate.</p>}
                </div>
              );
            })}
          </div>
        </>
      )}

      {v.companies && (
        <>
          <h2>By grading company</h2>
          <p className="small muted">Estimates by model {v.modelVersion}. Fees are sample values and must be checked on each company&apos;s website.</p>
          <div className="card" style={{ padding: 0, overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Grade odds</th>
                  <th>Tier and fee</th>
                  <th className="num">Expected gain</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {COMPANY_IDS.map((c) => {
                  const cv = v.companies![c];
                  return (
                    <tr key={c}>
                      <td>
                        <strong>{COMPANIES[c].name}</strong>
                        <div className="small muted">
                          most likely {cv.estimate.mostLikely} · {cv.estimate.confidence} confidence
                        </div>
                        {cv.estimate.limitingFactors.length > 0 && <div className="small muted">{cv.estimate.limitingFactors.join("; ")}</div>}
                      </td>
                      <td>
                        <div className="dist" aria-label={`Grade probabilities for ${c}`}>
                          {GRADES.filter((g) => g >= 5)
                            .slice()
                            .reverse()
                            .map((g) => (
                              <div key={g} title={`${g}: ${Math.round((cv.estimate.distribution[g] ?? 0) * 100)}%`} style={{ height: `${Math.max(2, (cv.estimate.distribution[g] ?? 0) * 60)}px` }} />
                            ))}
                        </div>
                        <div className="small muted" style={{ display: "flex", gap: 4 }}>
                          {GRADES.filter((g) => g >= 5)
                            .slice()
                            .reverse()
                            .map((g) => (
                              <span key={g} style={{ width: 22, textAlign: "center" }}>
                                {g}
                              </span>
                            ))}
                        </div>
                      </td>
                      <td className="small">
                        {cv.ev.tier ? `${cv.ev.tier.name}, ${money(cv.ev.feeCents, cur)}` : "—"}
                        <div className="muted">declared {money(cv.ev.declaredValueCents, cur)}</div>
                      </td>
                      <td className="num">{cv.ev.recommendation === "NEED_PRICES" ? "—" : money(cv.ev.gainCents, cur)}</td>
                      <td>
                        <span className={`verdict ${cv.ev.recommendation}`} style={{ fontSize: "0.95rem" }}>
                          {VERDICT_LABEL[cv.ev.recommendation]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2>Sold prices</h2>
          <form action={pricesAction.bind(null, id)} className="card" style={{ overflowX: "auto" }}>
            <p className="small muted">Recent sold prices (not asking prices) for graded copies, in {cur}. Leave empty when unknown.</p>
            <table>
              <thead>
                <tr>
                  <th />
                  {[10, 9, 8, 7].map((g) => (
                    <th key={g}>{g}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPANY_IDS.map((c) => (
                  <tr key={c}>
                    <td>{c}</td>
                    {([10, 9, 8, 7] as const).map((g) => (
                      <td key={g}>
                        <input
                          name={`${c}-${g}`}
                          inputMode="decimal"
                          defaultValue={v.companies![c].prices[g] !== undefined ? (v.companies![c].prices[g]! / 100).toString() : ""}
                          aria-label={`${c} ${g} price`}
                          style={{ minWidth: 80 }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="submit" style={{ marginTop: 8 }}>
              Save prices
            </button>
          </form>
        </>
      )}

      <h2>Card details and defects you can see</h2>
      <form action={updateCardAction.bind(null, id)} className="card">
        <div className="row">
          <input name="name" defaultValue={v.card.name} required style={{ flex: 2 }} />
          <input name="setName" defaultValue={v.card.setName ?? ""} placeholder="Set" style={{ flex: 1 }} />
          <input name="number" defaultValue={v.card.number ?? ""} placeholder="Number" style={{ flex: 1 }} />
          <input name="raw" defaultValue={v.card.rawValueCents != null ? v.card.rawValueCents / 100 : ""} placeholder={`Raw value (${cur})`} inputMode="decimal" style={{ flex: 1 }} />
        </div>
        <p className="small muted">Photos cannot reliably show these: tell us if you see them under a light at an angle.</p>
        <div className="row">
          {(
            [
              ["crease", "Crease or bend"],
              ["stainsOrDents", "Stains or dents"],
              ["surfaceScratches", "Surface scratches"],
              ["printLines", "Print lines"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="row small" style={{ fontWeight: 400, margin: 0 }}>
              <input type="checkbox" name={k} defaultChecked={v.card[k]} /> {label}
            </label>
          ))}
        </div>
        <button type="submit" style={{ marginTop: 8 }}>
          Save
        </button>
      </form>

      <h2>Retake photos</h2>
      <form action={reanalyzeAction.bind(null, id)} className="card row" encType="multipart/form-data">
        <input type="file" name="front" accept="image/jpeg,image/png,image/webp" required />
        <input type="file" name="back" accept="image/jpeg,image/png,image/webp" />
        <button type="submit" className="secondary" disabled={me.credits < 1}>
          Re-analyse (1 credit)
        </button>
      </form>

      <h2>Got it back from grading?</h2>
      <form action={outcomeAction.bind(null, id)} className="card row">
        <select name="company" style={{ width: "auto" }}>
          {COMPANY_IDS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select name="grade" style={{ width: "auto" }}>
          {GRADES.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <input name="cert" placeholder="Certificate number (optional)" style={{ flex: 1 }} />
        <button type="submit">Record grade</button>
      </form>
      {v.outcomes.length > 0 && (
        <ul>
          {v.outcomes.map((o) => (
            <li key={o.createdAt.toISOString()}>
              {o.company} {o.grade} {o.predictedGrade !== null && <span className="muted small">(we predicted {o.predictedGrade})</span>}
            </li>
          ))}
        </ul>
      )}

      <form action={deleteCardAction.bind(null, id)} style={{ marginTop: 32 }}>
        <button className="danger" type="submit">
          Delete this card and its photos
        </button>
      </form>
    </>
  );
}
